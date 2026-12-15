"""
Dónde está el problema de cada caso (S14e, docs/14 §6). Ocludent dijo que es lo más importante:
"saber en qué estado está cada caso y dónde está el problema". Tres respuestas, todas de lectura:

- `semaforo`: una frase arriba del caso ("Va bien", "Se demora en Fresado (venció hoy 09:00)").
- `tiempos`: cuánto esperó cada etapa en la fila y cuánto se trabajó (inicio, iniciada_en, fin).
- `buscar`: desde cualquier pantalla, un caso en una línea ("C-0412 · en Fresado, la tiene
  Pedro, la termina hoy 14:00, despacho mañana 10:00").

Qué pesa más sale de casos/prioridad.py, como en el resto: el semáforo no tiene un orden propio.
"""

from django.db.models import Case, IntegerField, Q, Value, When
from django.utils import timezone

from . import prioridad
from .models import Caso, EtapaTrabajo
from .plazos import compromiso_vencido, esta_demorada, momento_de_despacho, no_llega
from .servicios import listo_para_despachar

_DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom']

#: Piezas FDI que el buscador reconoce como pieza (además de como número de caso).
_PIEZAS_FDI = {f'{c}{p}' for c in range(1, 5) for p in range(1, 9)}

#: Cuántos casos devuelve el buscador: es para encontrar uno, no para listar.
RESULTADOS = 8


def cuando(momento):
    """ "ayer 10:00", "hoy 14:00", "mañana 09:30" o "jue 10/12 14:00"."""
    local = timezone.localtime(momento)
    dias = (local.date() - timezone.localdate()).days
    dia = {-1: 'ayer', 0: 'hoy', 1: 'mañana'}.get(dias, f'{_DIAS[local.weekday()]} {local.day}/{local.month}')
    return f'{dia} {local:%H:%M}'


def _nombre(membresia):
    return membresia.usuario.nombre_visible if membresia is not None else None


def _quien(etapa):
    """Quién la tiene: quien la tomó en su plan (S14f) o, si nadie, quien la empezó."""
    if etapa.asignada_a_id:
        return _nombre(etapa.asignada_a)
    return _nombre(etapa.iniciada_por) if etapa.iniciada_por_id else None


def _actuales(caso):
    """Las etapas en curso de cada trabajo, en el orden de los trabajos."""
    return [e for e in (t.etapa_actual for t in caso.trabajos.all()) if e is not None]


def _nombres(etapas) -> str:
    nombres = list(dict.fromkeys(e.nombre for e in etapas))
    return ' y '.join(nombres)


def _demorada(etapa, ahora) -> bool:
    # Pasarse de la hora que uno dijo es lo mismo que pasarse del vencimiento (como en Mis cajas).
    return esta_demorada(etapa, ahora) or compromiso_vencido(etapa, ahora)


def _foco(etapas, ahora):
    """La etapa que explica el estado: la demorada, la que no llega o, si no, la primera."""
    for criterio in (lambda e: _demorada(e, ahora), no_llega):
        elegida = next((e for e in etapas if criterio(e)), None)
        if elegida is not None:
            return elegida
    return etapas[0] if etapas else None


# --- Semáforo -----------------------------------------------------------------------------------


def _luz(color, motivo, frase):
    return {'color': color, 'motivo': motivo, 'frase': frase}


def semaforo(caso, ahora=None):
    """El estado del caso en una frase y un color: `bien`, `atencion`, `problema` o `cerrado`.

    Primero lo que frena (un cambio sin leer, una pausa, la espera del odontólogo): mientras eso
    no se resuelva, nada avanza y es lo único que importa. Después, lo que dice
    casos/prioridad.py (demorada, no llega, atrasado), y si nada de eso pasa, dónde está y con quién.
    """
    ahora = ahora or timezone.now()
    if caso.estado == Caso.Estado.CANCELADO:
        motivo = caso.motivo_cancelacion.strip()
        return _luz('cerrado', 'cancelado', f'Cancelado: {motivo}' if motivo else 'Cancelado')
    if caso.estado == Caso.Estado.ENTREGADO:
        return _luz('cerrado', 'entregado', 'Entregado')

    actuales = _actuales(caso)
    donde = _nombres(actuales)
    if caso.cambio_pendiente_id:
        frase = f'Frenado: cambio sin leer en {donde}' if donde else 'Frenado: cambio sin leer'
        return _luz('problema', 'sin_leer', frase)
    if caso.pausado:
        motivo = caso.pausa_motivo.strip()
        frase = f'Pausado: {motivo}' if motivo else f'Pausado desde {cuando(caso.pausa_desde or ahora)}'
        return _luz('atencion', 'pausa', frase)
    if caso.en_espera:
        return _luz('atencion', 'espera', f'Espera al odontólogo desde {cuando(caso.espera_desde or ahora)}')

    trabajos = list(caso.trabajos.all())
    despacho = momento_de_despacho(caso)
    if trabajos and all(listo_para_despachar(t) for t in trabajos):
        if despacho is None:
            return _luz('bien', 'listo', 'Listo para despachar')
        if despacho < ahora:
            return _luz('problema', 'atrasado', f'Listo, pero no salió: se prometió para {cuando(despacho)}')
        return _luz('bien', 'listo', f'Listo para despachar, sale {cuando(despacho)}')

    atrasado = caso.fecha_prometida is not None and caso.fecha_prometida < timezone.localdate()
    nivel = prioridad.nivel(
        demorada=any(_demorada(e, ahora) for e in actuales),
        no_llega=any(no_llega(e) for e in actuales),
        atrasado=atrasado,
    )
    foco = _foco(actuales, ahora)
    if nivel == prioridad.Nivel.DEMORADA:
        if esta_demorada(foco, ahora):
            return _luz('problema', 'demorada', f'Se demora en {foco.nombre} (venció {cuando(foco.vence)})')
        return _luz('problema', 'demorada', f'Se pasó de la hora en {foco.nombre} (dijo {cuando(foco.compromiso)})')
    if nivel == prioridad.Nivel.NO_LLEGA:
        frase = f'No llega a tiempo en {foco.nombre}: la termina {cuando(foco.compromiso)} y vence {cuando(foco.vence)}'
        return _luz('atencion', 'no_llega', frase)
    if nivel == prioridad.Nivel.ATRASADO:
        return _luz('problema', 'atrasado', f'Atrasado: se prometió para el {caso.fecha_prometida:%d/%m}')

    partes = [f'en {donde}'] if donde else []
    if foco is not None:
        quien = _quien(foco)
        if quien:
            partes.append(f'la tiene {quien}')
        if foco.compromiso is not None:
            partes.append(f'la termina {cuando(foco.compromiso)}')
    return _luz('bien', 'bien', 'Va bien: ' + ', '.join(partes) if partes else 'Va bien')


# --- Esperas por etapa --------------------------------------------------------------------------


def _minutos(desde, hasta):
    if desde is None or hasta is None:
        return None
    return max(round((hasta - desde).total_seconds() / 60), 0)


def _tiempos_de_etapa(etapa, ahora):
    """La espera en la fila es desde que la etapa llegó (`inicio`) hasta que alguien tocó
    "Iniciar"; el trabajo, desde ahí hasta que se cerró. Una etapa que se cerró sin iniciar no
    tiene cómo separar las dos cosas: solo se sabe el total, y no se inventa el resto."""
    en_curso = etapa.estado == EtapaTrabajo.Estado.EN_CURSO
    hasta = etapa.fin or (ahora if en_curso else None)
    if etapa.inicio is None or hasta is None:
        espera = trabajo = total = None
    elif etapa.iniciada_en is not None:
        espera = _minutos(etapa.inicio, etapa.iniciada_en)
        trabajo = _minutos(etapa.iniciada_en, hasta)
        total = _minutos(etapa.inicio, hasta)
    elif en_curso:
        # Llegó y nadie la tomó: todo lo que pasó es espera, y sigue corriendo.
        espera, trabajo, total = _minutos(etapa.inicio, ahora), None, _minutos(etapa.inicio, ahora)
    else:
        espera, trabajo, total = None, None, _minutos(etapa.inicio, hasta)
    return {
        'orden': etapa.orden,
        'nombre': etapa.nombre,
        'rol': etapa.rol,
        'estado': etapa.estado,
        'llego': etapa.inicio,
        'iniciada': etapa.iniciada_en,
        'fin': etapa.fin,
        'quien': _nombre(etapa.hecha_por or etapa.iniciada_por),
        'vence': etapa.vence,
        'tarde': etapa.fin is not None and etapa.vence is not None and etapa.fin > etapa.vence,
        'espera_min': espera,
        'trabajo_min': trabajo,
        'total_min': total,
    }


def tiempos(caso, ahora=None):
    ahora = ahora or timezone.now()
    trabajos = []
    for trabajo in caso.trabajos.all():
        etapas = [_tiempos_de_etapa(e, ahora) for e in trabajo.etapas.all()]
        con_espera = [e for e in etapas if e['espera_min']]
        mayor = max(con_espera, key=lambda e: e['espera_min'], default=None)
        trabajos.append(
            {
                'trabajo': trabajo.pk,
                'item': trabajo.item.nombre,
                'etapas': etapas,
                'espera_min': sum(e['espera_min'] or 0 for e in etapas),
                'trabajo_min': sum(e['trabajo_min'] or 0 for e in etapas),
                'mayor_espera': mayor['nombre'] if mayor else None,
            }
        )
    return {'ahora': ahora, 'trabajos': trabajos}


# --- Buscador -----------------------------------------------------------------------------------


def ubicacion(caso, ahora=None):
    """Dónde está el caso, por partes, para que el buscador lo muestre como ficha y no como texto
    corrido. `donde` es la etapa (o "Listo para despachar", "Entregado", "Cancelado")."""
    ahora = ahora or timezone.now()
    vacio = {'donde': '', 'quien': None, 'termina': None, 'despacho': None, 'despacho_vencido': False, 'tomada': False}
    if caso.estado == Caso.Estado.CANCELADO:
        return {**vacio, 'donde': 'Cancelado'}
    if caso.estado == Caso.Estado.ENTREGADO:
        return {**vacio, 'donde': 'Entregado'}
    partes = dict(vacio)
    trabajos = list(caso.trabajos.all())
    if trabajos and all(listo_para_despachar(t) for t in trabajos):
        partes['donde'] = 'Listo para despachar'
    else:
        actuales = _actuales(caso)
        foco = _foco(actuales, ahora)
        if foco is not None:
            partes['donde'] = _nombres(actuales)
            partes['quien'] = _quien(foco)
            partes['tomada'] = True
            if foco.compromiso is not None:
                partes['termina'] = cuando(foco.compromiso)
    despacho = momento_de_despacho(caso)
    if despacho is not None:
        partes['despacho'] = cuando(despacho)
        partes['despacho_vencido'] = despacho < ahora
    return partes


def linea(caso, ahora=None):
    """El caso en una línea: dónde está, quién lo tiene, para cuándo y cuándo sale."""
    u = ubicacion(caso, ahora)
    if caso.estado in (Caso.Estado.CANCELADO, Caso.Estado.ENTREGADO):
        return f'{caso.codigo} · {u["donde"].lower()}'
    partes = []
    if u['donde'] == 'Listo para despachar':
        partes.append('listo para despachar')
    elif u['tomada']:
        partes.append(f'en {u["donde"]}')
        partes.append(f'la tiene {u["quien"]}' if u['quien'] else 'nadie la tomó')
        if u['termina']:
            partes.append(f'la termina {u["termina"]}')
    partes.append(f'despacho {u["despacho"]}' if u['despacho'] else 'sin fecha de despacho')
    return f'{caso.codigo} · ' + ', '.join(partes)


def buscar(laboratorio, texto, limite=RESULTADOS):
    """Por número (C-0412, 0412 o 412), iniciales del paciente, odontólogo, clínica o pieza FDI.
    Cada palabra achica la búsqueda. Lo abierto primero, los urgentes arriba, lo más nuevo antes."""
    palabras = texto.split()[:5]
    if not palabras:
        return []
    filtrados = Caso.objects.filter(laboratorio=laboratorio)
    for palabra in palabras:
        condicion = (
            Q(paciente__icontains=palabra)
            | Q(cliente__razon_social__unaccent__icontains=palabra)
            | Q(profesional__apellido__unaccent__icontains=palabra)
            | Q(profesional__nombre__unaccent__icontains=palabra)
        )
        digitos = ''.join(c for c in palabra if c.isdigit())
        if digitos:
            condicion |= Q(numero=int(digitos))
        if palabra in _PIEZAS_FDI:
            condicion |= Q(trabajos__piezas__has_key=palabra)
        filtrados = filtrados.filter(condicion)
    casos = (
        Caso.objects.filter(pk__in=filtrados.values('pk'))
        .annotate(
            cerrado=Case(When(estado=Caso.Estado.ABIERTO, then=Value(0)), default=Value(1), output_field=IntegerField())
        )
        .order_by('cerrado', '-urgente', '-numero')
        .select_related('laboratorio', 'profesional', 'cliente')
        .prefetch_related(
            'trabajos__item__familia',
            'trabajos__etapas__iniciada_por__usuario',
            'trabajos__etapas__compromiso_por__usuario',
            'trabajos__etapas__asignada_a__usuario',
        )[:limite]
    )
    ahora = timezone.now()
    return [
        {
            **_para_el_buscador(caso, ahora),
            'caso': caso.pk,
            'codigo': caso.codigo,
            'linea': linea(caso, ahora),
            'semaforo': semaforo(caso, ahora),
            'estado': caso.estado,
            'paciente': caso.paciente,
            'profesional': caso.profesional.nombre_completo,
            'urgente': caso.urgente,
        }
        for caso in casos
    ]


def _para_el_buscador(caso, ahora):
    u = ubicacion(caso, ahora)
    u.pop('tomada')
    trabajos = list(caso.trabajos.all())
    u['trabajo'] = trabajos[0].item.nombre if trabajos else ''
    u['mas_trabajos'] = max(0, len(trabajos) - 1)
    u['color_familia'] = trabajos[0].item.familia.color if trabajos else ''
    return u
