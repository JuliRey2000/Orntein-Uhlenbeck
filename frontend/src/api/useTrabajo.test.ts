import { act, renderHook, waitFor } from '@testing-library/react';

import { ApiError } from './errores';
import type { JobAccepted, JobOut } from './schema';
import { useTrabajo } from './useTrabajo';

function trabajo(status: JobOut['status'], progress = 0): JobOut {
  return { id: 'j1', kind: 'comparacion', title: '', status, progress, created_at: '' };
}
const aceptado = { job_id: 'j1' } as JobAccepted;

describe('useTrabajo', () => {
  it('sigue el progreso hasta completar', async () => {
    const estados = [trabajo('en_curso', 0.5), trabajo('completado', 1)];
    const api = {
      trabajo: vi.fn(() => Promise.resolve(estados.shift()!)),
      cancelarTrabajo: vi.fn(),
    };
    const { result } = renderHook(() => useTrabajo(api));
    expect(result.current.fase).toBe('inactivo');
    await act(async () => {
      await result.current.iniciar(() => Promise.resolve(aceptado), 1);
    });
    expect(result.current.fase).toBe('completado');
    expect(result.current.progreso).toBe(1);
    expect(result.current.enCurso).toBe(false);
  });

  it('seguir(id) engancha un trabajo que ya existe: progreso y cancelación (DELETE) como iniciar', async () => {
    const api = {
      trabajo: vi.fn(() => Promise.resolve(trabajo('en_curso', 0.3))),
      cancelarTrabajo: vi.fn(() => Promise.resolve(trabajo('cancelado'))),
    };
    const { result } = renderHook(() => useTrabajo(api));
    let promesa!: Promise<JobOut | null>;
    act(() => {
      promesa = result.current.seguir('j1', 5);
    });
    expect(result.current.enCurso).toBe(true);
    await waitFor(() => expect(result.current.progreso).toBe(0.3));
    expect(api.trabajo).toHaveBeenCalledWith('j1', expect.anything());
    act(() => result.current.cancelar());
    await act(async () => {
      expect(await promesa).toBeNull();
    });
    expect(result.current.fase).toBe('cancelado');
    expect(api.cancelarTrabajo).toHaveBeenCalledWith('j1');
  });

  it('un error queda en español y no es una cancelación', async () => {
    const api = { trabajo: vi.fn(), cancelarTrabajo: vi.fn() };
    const { result } = renderHook(() => useTrabajo(api));
    await act(async () => {
      await result.current.iniciar(() => Promise.reject(new ApiError('PETICION_INVALIDA', 'Mal.')));
    });
    expect(result.current.fase).toBe('error');
    expect(result.current.error?.message).toBe('Mal.');
  });

  it('cancelar y desmontar cancelan el trabajo en la API', async () => {
    const api = {
      trabajo: vi.fn(() => Promise.resolve(trabajo('en_curso', 0.2))),
      cancelarTrabajo: vi.fn(() => Promise.resolve(trabajo('cancelado'))),
    };
    const { result, unmount } = renderHook(() => useTrabajo(api));
    let promesa!: Promise<JobOut | null>;
    act(() => {
      promesa = result.current.iniciar(() => Promise.resolve(aceptado), 5);
    });
    await waitFor(() => expect(result.current.progreso).toBe(0.2));
    act(() => result.current.cancelar());
    await act(async () => {
      expect(await promesa).toBeNull();
    });
    expect(result.current.fase).toBe('cancelado');
    expect(result.current.error).toBeNull();
    expect(api.cancelarTrabajo).toHaveBeenCalledWith('j1');

    act(() => {
      void result.current.iniciar(() => Promise.resolve(aceptado), 5);
    });
    await waitFor(() => expect(api.trabajo.mock.calls.length).toBeGreaterThan(2));
    unmount();
    await waitFor(() => expect(api.cancelarTrabajo).toHaveBeenCalledTimes(2));
  });
});
