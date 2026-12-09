"""Números de los valores que elige el alumno, escritos exactos en los textos (cierre de la fase 4,
decisión H81).

Un nivel α, una fracción de la división o el máximo de ventanas fallidas se escriben con todas sus
cifras (hasta 10 significativas), con coma decimal y sin notación científica: con decimales
fijos, α = 0,0001 se leía «0,00» o «0 %» y α = 0,0125 «0,01», un umbral distinto del que decide.
Las proporciones calculadas (por ejemplo, la fracción de ventanas fallidas) siguen su propio
redondeo en cada módulo.
"""

from __future__ import annotations

from decimal import Decimal


def plain_number(x: float) -> str:
    """``x`` con punto decimal, sin notación científica ni ceros sobrantes y con 10 cifras
    significativas como mucho (así 100 × 0,6 = 60,000000000000007 se escribe «60»)."""
    text = format(Decimal(repr(float(f"{x:.10g}"))), "f")
    return text.rstrip("0").rstrip(".") if "." in text else text


def format_pct(fraction: float) -> str:
    """Porcentaje exacto de un valor elegido, con espacio y coma decimal: 0.6 → «60 %»,
    0.0125 → «1,25 %», 0.0001 → «0,01 %». Nunca redondea un valor distinto de 0 a «0 %»."""
    return plain_number(100 * fraction).replace(".", ",") + " %"


def format_level(x: float) -> str:
    """Nivel de significancia con coma decimal: al menos 2 decimales y todos los que tenga
    (0.05 → «0,05», 0.1 → «0,10», 0.0125 → «0,0125», 0.0001 → «0,0001»)."""
    whole, _, decimals = plain_number(x).partition(".")
    return f"{whole},{decimals.ljust(2, '0')}"
