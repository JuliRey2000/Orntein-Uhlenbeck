/**
 * Controles de formulario comunes (etiqueta visible, ayuda accesible, errores en español).
 */
import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

import { cx } from '@/lib/cx';
import { esNumeroAmbiguo, formatNumber, parseNumero } from '@/lib/format';

import { InfoTooltip } from './InfoTooltip';

// ------------------------------------------------------------------ Boton

const VARIANTES = {
  primario: 'border-acento bg-acento text-white hover:bg-acento-oscuro',
  secundario: 'border-borde bg-superficie text-tinta hover:bg-fondo',
  peligro: 'border-bloqueo bg-superficie text-bloqueo hover:bg-bloqueo-fondo',
  sutil: 'border-transparent bg-transparent text-acento hover:bg-acento-suave',
} as const;

export type VarianteBoton = keyof typeof VARIANTES;

/**
 * Botón con variantes y estado de carga.
 *
 * Mientras carga NO usa el atributo `disabled` (decisión G101): el navegador sacaría el foco
 * al <body> y quien usa el teclado o un lector de pantalla perdería su posición tras cada
 * acción («Analizar el par», «Ejecutar el backtest»…). Queda `aria-disabled` y se ignoran
 * los clics (también el envío de un formulario con Intro) hasta que termina.
 */
export function Boton({
  variante = 'secundario',
  cargando = false,
  tamano = 'md',
  className,
  children,
  disabled,
  type = 'button',
  onClick,
  ...resto
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variante?: VarianteBoton;
  cargando?: boolean;
  tamano?: 'sm' | 'md';
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      aria-disabled={cargando || undefined}
      aria-busy={cargando || undefined}
      onClick={(e) => {
        if (cargando) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-md border font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60',
        tamano === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-sm',
        VARIANTES[variante],
        className,
      )}
      {...resto}
    >
      {cargando && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
}

// ------------------------------------------------------------- etiquetas

function Etiqueta({
  htmlFor,
  texto,
  ayuda,
  unidad,
}: {
  htmlFor: string;
  texto: ReactNode;
  ayuda?: string;
  unidad?: ReactNode;
}) {
  return (
    <span className="flex items-center gap-1 text-sm font-medium">
      <label htmlFor={htmlFor}>{texto}</label>
      {unidad && <span className="text-xs font-normal text-tinta-suave">({unidad})</span>}
      {ayuda && (
        <InfoTooltip
          texto={ayuda}
          etiqueta={`Ayuda: ${typeof texto === 'string' ? texto : 'campo'}`}
        />
      )}
    </span>
  );
}

const CLASE_ENTRADA =
  'w-full rounded-md border border-borde bg-superficie px-2.5 py-1.5 text-sm tabular-nums disabled:bg-fondo disabled:text-tinta-suave aria-[invalid=true]:border-bloqueo';

// ------------------------------------------------------------ CampoNumero

/**
 * Campo numérico en formato español: acepta «0,05», «0.05», «10.000» o «10000».
 * Llama a `onCambio` SOLO al confirmar (salir del campo o Enter) y con un número válido
 * dentro de [min, max]; si no, muestra el error y no cambia nada. Así no se invalidan
 * los resultados con cada tecla.
 */
export function CampoNumero({
  etiqueta,
  valor,
  onCambio,
  min,
  max,
  entero = false,
  decimales = 6,
  unidad,
  ayuda,
  permitirVacio = false,
  deshabilitado = false,
  placeholder,
  className,
}: {
  etiqueta: ReactNode;
  valor: number | null | undefined;
  onCambio: (valor: number | null) => void;
  min?: number;
  max?: number;
  /** Solo enteros. */
  entero?: boolean;
  /** Máximo de decimales al mostrar (sin ceros finales). */
  decimales?: number;
  unidad?: ReactNode;
  ayuda?: string;
  /** Si es true, vaciar el campo llama a onCambio(null) (p. ej. «automático»). */
  permitirVacio?: boolean;
  deshabilitado?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const id = useId();
  const idError = `${id}-error`;
  const [texto, setTexto] = useState('');
  const [editando, setEditando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mostrado = editando
    ? texto
    : valor === null || valor === undefined
      ? ''
      : formatNumber(valor, { decimales: entero ? 0 : decimales, minDecimales: 0 });

  function confirmar() {
    setEditando(false);
    const t = texto.trim();
    if (t === '') {
      if (permitirVacio) {
        setError(null);
        if (valor !== null && valor !== undefined) onCambio(null);
      } else {
        setError('Escribe un valor.');
      }
      return;
    }
    if (esNumeroAmbiguo(t)) {
      // «10,000»: en español es 10, pero en México o en inglés es 10.000. No se adivina.
      const [entera = '', fraccion = ''] = t.replace(/[\s\u00a0\u202f]/g, '').split(',');
      setError(
        `«${t}» es ambiguo: ¿quisiste decir ${entera}.${fraccion} (con punto de miles) o ${entera},${fraccion.replace(/0+$/, '') || '0'} (con coma decimal)? Escríbelo sin ambigüedad: los miles con punto (10.000) y los decimales con coma (10,5).`,
      );
      return;
    }
    const n = parseNumero(t);
    if (n === null) {
      setError('Escribe un número (puedes usar coma o punto decimal).');
      return;
    }
    if (entero && !Number.isInteger(n)) {
      setError('Debe ser un número entero.');
      return;
    }
    if ((min !== undefined && n < min) || (max !== undefined && n > max)) {
      setError(
        min !== undefined && max !== undefined
          ? `Debe estar entre ${formatNumber(min, { decimales: 6, minDecimales: 0 })} y ${formatNumber(max, { decimales: 6, minDecimales: 0 })}.`
          : min !== undefined
            ? `Debe ser mayor o igual que ${formatNumber(min, { decimales: 6, minDecimales: 0 })}.`
            : `Debe ser menor o igual que ${formatNumber(max, { decimales: 6, minDecimales: 0 })}.`,
      );
      return;
    }
    setError(null);
    if (n !== valor) onCambio(n);
  }

  return (
    <div className={cx('space-y-1', className)}>
      <Etiqueta htmlFor={id} texto={etiqueta} ayuda={ayuda} unidad={unidad} />
      <input
        id={id}
        type="text"
        inputMode={entero ? 'numeric' : 'decimal'}
        autoComplete="off"
        value={mostrado}
        placeholder={placeholder}
        disabled={deshabilitado}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? idError : undefined}
        onFocus={() => {
          setTexto(mostrado);
          setEditando(true);
        }}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={confirmar}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            setError(null);
            setEditando(false);
          }
        }}
        className={CLASE_ENTRADA}
      />
      {error && (
        <p id={idError} className="text-xs text-bloqueo">
          {error}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------ CampoTexto

export function CampoTexto({
  etiqueta,
  valor,
  onCambio,
  ayuda,
  placeholder,
  deshabilitado = false,
  error,
  maxLength,
  className,
  autoComplete = 'off',
}: {
  etiqueta: ReactNode;
  valor: string;
  onCambio: (valor: string) => void;
  ayuda?: string;
  placeholder?: string;
  deshabilitado?: boolean;
  /** Error en español (se muestra bajo el campo). */
  error?: string | null;
  maxLength?: number;
  className?: string;
  autoComplete?: string;
}) {
  const id = useId();
  return (
    <div className={cx('space-y-1', className)}>
      <Etiqueta htmlFor={id} texto={etiqueta} ayuda={ayuda} />
      <input
        id={id}
        type="text"
        value={valor}
        placeholder={placeholder}
        disabled={deshabilitado}
        maxLength={maxLength}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onCambio(e.target.value)}
        className={CLASE_ENTRADA}
      />
      {error && (
        <p id={`${id}-error`} className="text-xs text-bloqueo">
          {error}
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------ CampoFecha

/** Fecha AAAA-MM-DD (selector nativo del navegador; el valor siempre es ISO). */
export function CampoFecha({
  etiqueta,
  valor,
  onCambio,
  min,
  max,
  ayuda,
  deshabilitado = false,
  className,
}: {
  etiqueta: ReactNode;
  /** AAAA-MM-DD o '' */
  valor: string;
  onCambio: (valor: string) => void;
  min?: string;
  max?: string;
  ayuda?: string;
  deshabilitado?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cx('space-y-1', className)}>
      <Etiqueta htmlFor={id} texto={etiqueta} ayuda={ayuda} />
      <input
        id={id}
        type="date"
        value={valor}
        min={min}
        max={max}
        disabled={deshabilitado}
        onChange={(e) => onCambio(e.target.value)}
        className={CLASE_ENTRADA}
      />
    </div>
  );
}

// -------------------------------------------------------------- Selector

export interface OpcionSelector<T extends string> {
  valor: T;
  etiqueta: string;
  deshabilitada?: boolean;
}

export function Selector<T extends string>({
  etiqueta,
  valor,
  opciones,
  onCambio,
  ayuda,
  deshabilitado = false,
  className,
}: {
  etiqueta: ReactNode;
  valor: T;
  opciones: readonly OpcionSelector<T>[];
  onCambio: (valor: T) => void;
  ayuda?: string;
  deshabilitado?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cx('space-y-1', className)}>
      <Etiqueta htmlFor={id} texto={etiqueta} ayuda={ayuda} />
      <select
        id={id}
        value={valor}
        disabled={deshabilitado}
        onChange={(e) => onCambio(e.target.value as T)}
        className={CLASE_ENTRADA}
      >
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor} disabled={o.deshabilitada}>
            {o.etiqueta}
          </option>
        ))}
      </select>
    </div>
  );
}

// --------------------------------------------------------------- Casilla

export function Casilla({
  etiqueta,
  marcada,
  onCambio,
  ayuda,
  deshabilitado = false,
  className,
}: {
  etiqueta: ReactNode;
  marcada: boolean;
  onCambio: (marcada: boolean) => void;
  ayuda?: string;
  deshabilitado?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cx('flex items-center gap-2 text-sm', className)}>
      <input
        id={id}
        type="checkbox"
        checked={marcada}
        disabled={deshabilitado}
        onChange={(e) => onCambio(e.target.checked)}
        className="h-4 w-4 accent-acento"
      />
      <label htmlFor={id}>{etiqueta}</label>
      {ayuda && (
        <InfoTooltip
          texto={ayuda}
          etiqueta={`Ayuda: ${typeof etiqueta === 'string' ? etiqueta : 'opción'}`}
        />
      )}
    </div>
  );
}
