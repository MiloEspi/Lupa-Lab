"""
Perfil del odontólogo (charla con Ocludent, 06/12/2026): quien revisa o diseña ve para quién
trabaja antes de arrancar. Cuánto pide y qué, si cancela, si cambia la ficha seguido, si hay que
pedirle cosas en la revisión. Sale de lo que el sistema ya guarda, sin tablas nuevas.

Lo que todavía no se guarda (cuánto pagó, si dejó algo sin pagar o sin retirar, reclamos) viene
`None`, nunca cero: un cero se lee como "nunca debió nada". La plata vive en el ERP del
laboratorio; se suma cuando se conecte (D7).
"""

from datetime import date

from django.db.models import Count, Max, Min, Q, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone

from .models import Caso, ConfirmacionLectura, RevisionTecnica, Trabajo
from .tablero import entregas_a_tiempo

MESES = 12
CANCELADOS = 5
RECIENTES = 8


def _meses(hasta, cuantos):
    """Los primeros de mes de los últimos `cuantos` meses, el más viejo primero."""
    anio, mes = hasta.year, hasta.month
    meses = []
    for _ in range(cuantos):
        meses.append(date(anio, mes, 1))
        anio, mes = (anio - 1, 12) if mes == 1 else (anio, mes - 1)
    return list(reversed(meses))


def perfil(profesional):
    laboratorio = profesional.laboratorio
    casos = Caso.objects.filter(laboratorio=laboratorio, profesional=profesional)
    cuentas = casos.aggregate(
        total=Count('id'),
        abiertos=Count('id', filter=Q(estado=Caso.Estado.ABIERTO)),
        entregados=Count('id', filter=Q(estado=Caso.Estado.ENTREGADO)),
        cancelados=Count('id', filter=Q(estado=Caso.Estado.CANCELADO)),
        primero=Min('fecha_ingreso'),
        ultimo=Max('fecha_ingreso'),
        con_cambios=Count('id', filter=Q(version_ficha__gt=1)),
        versiones=Sum('version_ficha'),
    )
    con_trabajos = casos.prefetch_related('trabajos__item__familia', 'trabajos__etapas')

    cancelados = [
        {'caso': c.pk, 'codigo': c.codigo, 'fecha_ingreso': c.fecha_ingreso, 'motivo': c.motivo_cancelacion}
        for c in con_trabajos.filter(estado=Caso.Estado.CANCELADO).order_by('-fecha_ingreso', '-numero')[:CANCELADOS]
    ]

    por_tipo = [
        {
            'item': f['item__nombre'],
            'familia': f['item__familia__nombre'],
            'color': f['item__familia__color'],
            'trabajos': f['trabajos'],
        }
        for f in Trabajo.objects.filter(caso__in=casos)
        .values('item__nombre', 'item__familia__nombre', 'item__familia__color')
        .annotate(trabajos=Count('id'))
        .order_by('-trabajos', 'item__nombre')
    ]

    meses = _meses(timezone.localdate(), MESES)
    por_mes_db = {
        f['mes']: f['casos']
        for f in casos.filter(fecha_ingreso__gte=meses[0])
        .annotate(mes=TruncMonth('fecha_ingreso'))
        .values('mes')
        .annotate(casos=Count('id'))
    }
    por_mes = [{'mes': m.strftime('%Y-%m'), 'casos': por_mes_db.get(m, 0)} for m in meses]

    recientes = []
    for c in con_trabajos.order_by('-fecha_ingreso', '-numero')[:RECIENTES]:
        trabajo = next(iter(c.trabajos.all()), None)
        actual = trabajo.etapa_actual if trabajo else None
        recientes.append(
            {
                'caso': c.pk,
                'codigo': c.codigo,
                'fecha_ingreso': c.fecha_ingreso,
                'item': trabajo.item.nombre if trabajo else '',
                'estado': c.estado,
                'etapa': actual.nombre if actual else None,
            }
        )

    total = cuentas['total']
    return {
        'profesional': {
            'id': profesional.pk,
            'nombre': profesional.nombre_completo,
            'matricula': profesional.matricula,
        },
        'casos': {k: cuentas[k] for k in ('total', 'abiertos', 'entregados', 'cancelados')},
        'primer_pedido': cuentas['primero'],
        'ultimo_pedido': cuentas['ultimo'],
        'entregas_a_tiempo': entregas_a_tiempo(laboratorio, casos),
        'cambios': {'casos': cuentas['con_cambios'], 'total': (cuentas['versiones'] or 0) - total},
        'rehechos': ConfirmacionLectura.objects.filter(revision__caso__in=casos, rehacer=True).count(),
        'pedidos_de_revision': RevisionTecnica.objects.filter(
            caso__in=casos, decision=RevisionTecnica.Decision.PEDIR
        ).count(),
        'por_tipo': por_tipo,
        'por_mes': por_mes,
        'cancelados': cancelados,
        'recientes': recientes,
        'facturado': None,
        'impagos': None,
        'reclamos': None,
    }
