"""
Cómo funciona el laboratorio, en números (tablero): en qué se va el tiempo, qué pasa en cada etapa,
cuánta gente hay, qué trabajos y qué odontólogos entran y por qué vuelven las piezas. El tablero
muestra y deja comparar y probar; no recomienda: las decisiones son del laboratorio.
Sin tablas nuevas: todo sale de las etapas, las marcas y el registro de actividad que ya deja el uso diario.

Cómo se mide:

- **Horas de jornada.** Una caja que queda en la fila a las 18 y se toma a las 8 no esperó 14 horas.
  Todo se cuenta sobre un eje que solo avanza con el laboratorio abierto (`Jornada`).
- **Cada hora de un trabajo cae en un solo lugar**: alguien lo trabajaba, estaba en la fila, se
  esperaba al odontólogo, estaba frenado, se rehacía o ya estaba listo esperando el despacho. Las
  partes suman el total. Una etapa que se cerró sin tocar "Iniciar" queda como "sin detalle": no se
  inventa el reparto.
- **La plata no está** (vive en el ERP, D7) y **las máquinas tampoco**: la pantalla lo aclara.
- Las personas aparecen por cobertura (quién sabe hacer qué), nunca por velocidad: no es un ranking.
"""

from bisect import bisect_right
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from math import ceil
from statistics import median
from zoneinfo import ZoneInfo

from django.db.models import Count, Q
from django.utils import timezone

from archivos.models import Archivo, VersionEscaneo
from auditoria.models import Evento
from cuentas.models import Membresia, Rol

from .models import Caso, ConfirmacionLectura, EtapaTrabajo, RevisionTecnica, Trabajo
from .plazos import es_habil

PERIODOS = {'30': 30, '90': 90, '180': 180}

#: Con menos casos que esto no se compara con el período anterior: sería leer el azar.
MINIMO = 10
#: Hasta cuántos días hábiles se puede probar un plazo en la pantalla.
PLAZO_MAXIMO = 30
ROLES = [Rol.RECEPCION, Rol.REVISION, Rol.CAD, Rol.PRODUCCION, Rol.CONTROL]

#: Las partes en que se reparte el tiempo de un trabajo, en el orden en que se muestran.
PARTES = ['trabajo', 'fila', 'odontologo', 'frenado', 'rehacer', 'despacho', 'sin_detalle']
#: A qué parte va cada freno del caso.
_FRENOS = {'pedido': 'odontologo', 'pausa': 'frenado', 'cambio': 'frenado'}


# --- El eje de las horas de jornada ---------------------------------------------------------------


class Jornada:
    """Convierte un momento en horas de laboratorio abierto desde `desde`. Con eso, la duración de
    cualquier cosa es una resta y las noches, los fines de semana y los feriados no cuentan."""

    def __init__(self, laboratorio, desde, hasta):
        self.zona = ZoneInfo(laboratorio.zona_horaria)
        inicio, fin = laboratorio.inicio_de_jornada, laboratorio.fin_de_jornada
        self.horas_por_dia = max((fin.hour * 60 + fin.minute - inicio.hour * 60 - inicio.minute) / 60, 1)
        feriados = set(laboratorio.feriados)
        dia, ultimo = desde.astimezone(self.zona).date(), hasta.astimezone(self.zona).date()
        self._aperturas, self._previas, previas = [], [], 0.0
        while dia <= ultimo:
            if es_habil(dia, feriados):
                # En segundos: comparar fechas con zona horaria, decenas de miles de veces, es lo que tarda.
                self._aperturas.append(datetime.combine(dia, inicio, tzinfo=self.zona).timestamp())
                self._previas.append(previas)
                previas += self.horas_por_dia
            dia += timedelta(days=1)

    def pos(self, momento):
        segundos = momento.timestamp()
        i = bisect_right(self._aperturas, segundos) - 1
        if i < 0:
            return 0.0
        transcurrido = (segundos - self._aperturas[i]) / 3600
        return self._previas[i] + min(transcurrido, self.horas_por_dia)

    def dias(self, horas):
        return horas / self.horas_por_dia


def _restar(desde, hasta, bloqueos):
    """Lo que queda de un tramo sin los frenos, y cuánto se llevó cada freno."""
    libres, frenos, cursor = [], Counter(), desde
    for a, b, tipo in bloqueos:
        a, b = max(a, cursor), min(b, hasta)
        if b <= a:
            continue
        frenos[tipo] += b - a
        if a > cursor:
            libres.append((cursor, a))
        cursor = b
    if hasta > cursor:
        libres.append((cursor, hasta))
    return libres, frenos


def _largo(tramos):
    return sum(b - a for a, b in tramos)


def _union(tramos):
    """Horas cubiertas por al menos un tramo: tener cuatro cajas abiertas a la vez es una hora de
    trabajo por hora, no cuatro."""
    total, fin = 0.0, float('-inf')
    for a, b in sorted(tramos):
        if b > fin:
            total += b - max(a, fin)
            fin = b
    return total


def _percentil(valores, p):
    """El valor que no supera `p` de los casos (por rango, sin interpolar: siempre es un caso real)."""
    ordenados = sorted(valores)
    return ordenados[max(ceil(p * len(ordenados)) - 1, 0)]


def _prom(valores):
    return sum(valores) / len(valores) if valores else None


def _redondo(valor, decimales=1):
    return None if valor is None else round(valor, decimales)


def _parte(n, total):
    """Proporción (0 a 1) o `None` si no hay sobre qué medir: un cero se leería como "ninguno"."""
    return round(n / total, 3) if total else None


# --- Lectura de la base ---------------------------------------------------------------------------


@dataclass(slots=True)
class Paso:
    """Una etapa ya leída, con su tiempo repartido en horas de jornada."""

    caso: object
    nombre: str
    rol: str
    orden: int
    tipo: str  # 'interna' | 'consultorio' | 'despacho'
    dias: int
    inicio: datetime
    iniciada: datetime | None
    fin: datetime | None
    vence: datetime | None
    quien: object
    estado: str
    desde: float = 0.0
    hasta: float = 0.0
    partes: Counter = field(default_factory=Counter)
    #: Tramos (inicio, fin, parte) sobre el eje, para dibujar la historia.
    tramos: list = field(default_factory=list)


@dataclass(slots=True)
class Pieza:
    """Un trabajo del caso con sus pasos."""

    caso: object
    item: object
    item_nombre: str
    familia: object
    pasos: list = field(default_factory=list)
    partes: Counter = field(default_factory=Counter)


@dataclass(slots=True)
class Pedido:
    """Un caso con lo que hace falta para los indicadores."""

    id: object
    numero: int
    creado: datetime
    estado: str
    prometida: object
    profesional: object
    impresion: bool
    #: Hoy no se puede trabajar: pausado, esperando al odontólogo o con un cambio sin leer.
    frenado: bool
    entregado: datetime | None = None
    piezas: list = field(default_factory=list)
    bloqueos: list = field(default_factory=list)
    dias: float | None = None
    dias_prometidos: float | None = None
    a_tiempo: bool | None = None

    @property
    def familia(self):
        return self.piezas[0].familia if self.piezas else None


_ABREN = {'caso_pausado': 'pausa', 'cambio_registrado': 'cambio', 'revision_tecnica': 'pedido'}
_CIERRAN = {'caso_reanudado': 'pausa', 'cambio_confirmado': 'cambio', 'espera_resuelta': 'pedido'}


def _bloqueos(eventos, jornada, ahora):
    """Los tramos en que el caso estuvo frenado, del registro de actividad. Si dos frenos se pisan,
    el tiempo es del que empezó primero: cada hora se cuenta una sola vez."""
    abiertos, tramos = {}, []
    for accion, cuando, despues in eventos:
        if accion in _ABREN:
            if accion == 'revision_tecnica' and (despues or {}).get('decision') != 'pedir':
                continue
            abiertos.setdefault(_ABREN[accion], cuando)
        elif accion in _CIERRAN and _CIERRAN[accion] in abiertos:
            tipo = _CIERRAN[accion]
            tramos.append((abiertos.pop(tipo), cuando, tipo))
        elif accion in ('caso_entregado', 'caso_cancelado'):
            tramos += [(desde, cuando, tipo) for tipo, desde in abiertos.items()]
            abiertos = {}
    tramos += [(desde, ahora, tipo) for tipo, desde in abiertos.items()]
    return sorted((jornada.pos(a), jornada.pos(b), tipo) for a, b, tipo in tramos)


def _repartir(paso, bloqueos, jornada, ahora):
    """Reparte el tiempo de una etapa entre sus partes."""
    paso.desde, paso.hasta = jornada.pos(paso.inicio), jornada.pos(paso.fin or ahora)

    def sumar(desde, hasta, parte):
        libres, frenos = _restar(desde, hasta, bloqueos)
        paso.partes[parte] += _largo(libres)
        paso.tramos += [(a, b, parte) for a, b in libres]
        for tipo, horas in frenos.items():
            paso.partes[_FRENOS[tipo]] += horas
            paso.partes[f'_{tipo}'] += horas

    if paso.tipo != 'interna':
        paso.partes['odontologo' if paso.tipo == 'consultorio' else 'despacho'] += paso.hasta - paso.desde
        paso.tramos.append((paso.desde, paso.hasta, 'odontologo' if paso.tipo == 'consultorio' else 'despacho'))
    elif paso.iniciada is not None:
        corte = min(max(jornada.pos(paso.iniciada), paso.desde), paso.hasta)
        sumar(paso.desde, corte, 'fila')
        sumar(corte, paso.hasta, 'trabajo')
    else:
        sumar(paso.desde, paso.hasta, 'sin_detalle' if paso.fin else 'fila')


def _leer(laboratorio, desde, ahora):
    """Los casos que estaban abiertos o se movieron desde `desde`, con todo su recorrido."""
    del_periodo = Caso.objects.filter(laboratorio=laboratorio).filter(
        Q(estado=Caso.Estado.ABIERTO) | Q(actualizado__gte=desde)
    )
    pedidos = {
        c['id']: Pedido(
            id=c['id'],
            numero=c['numero'],
            creado=c['creado'],
            estado=c['estado'],
            prometida=c['fecha_prometida'],
            profesional=c['profesional'],
            impresion=c['llega_impresion'],
            frenado=c['en_espera'] or c['pausado'] or c['cambio_pendiente'] is not None,
        )
        for c in del_periodo.values(
            'id',
            'numero',
            'creado',
            'estado',
            'fecha_prometida',
            'profesional',
            'llega_impresion',
            'en_espera',
            'pausado',
            'cambio_pendiente',
        )
    }
    primero = min((p.creado for p in pedidos.values()), default=desde)
    jornada = Jornada(laboratorio, min(primero, desde) - timedelta(days=7), ahora)

    eventos = defaultdict(list)
    acciones = [*_ABREN, *_CIERRAN, 'caso_entregado', 'caso_cancelado']
    for objeto, accion, cuando, despues in (
        Evento.objects.filter(laboratorio=laboratorio, accion__in=acciones, cuando__gte=primero)
        .order_by('cuando')
        .values_list('objeto_id', 'accion', 'cuando', 'despues')
    ):
        eventos[objeto].append((accion, cuando, despues))

    piezas = {}
    for t in (
        Trabajo.objects.filter(caso__in=del_periodo)
        .order_by('caso', 'orden')
        .values('id', 'caso', 'item', 'item__nombre', 'item__familia')
    ):
        pieza = Pieza(caso=t['caso'], item=t['item'], item_nombre=t['item__nombre'], familia=t['item__familia'])
        piezas[t['id']] = pieza
        pedidos[t['caso']].piezas.append(pieza)

    filas = defaultdict(list)
    for e in (
        EtapaTrabajo.objects.filter(trabajo__caso__in=del_periodo)
        .order_by('orden')
        .values(
            'trabajo', 'nombre', 'rol', 'orden', 'en_consultorio', 'dias', 'inicio', 'iniciada_en', 'fin', 'vence',
            'iniciada_por', 'hecha_por', 'estado',
        )
    ):  # fmt: skip
        filas[e['trabajo']].append(e)

    for p in pedidos.values():
        suyos = eventos.get(str(p.id), [])
        p.bloqueos = _bloqueos(suyos, jornada, ahora)
        p.entregado = next((cuando for accion, cuando, _ in reversed(suyos) if accion == 'caso_entregado'), None)
        if p.estado != Caso.Estado.ENTREGADO:
            p.entregado = None
        if p.entregado is not None:
            p.dias = jornada.dias(jornada.pos(p.entregado) - jornada.pos(p.creado))
            if p.prometida is not None:
                p.a_tiempo = p.entregado.astimezone(jornada.zona).date() <= p.prometida

    for trabajo, pieza in piezas.items():
        _armar_pasos(pieza, filas[trabajo], pedidos[pieza.caso], jornada, ahora)
    return list(pedidos.values()), jornada


def _armar_pasos(pieza, filas, pedido, jornada, ahora):
    anterior = None
    for e in filas:
        if e['inicio'] is None:
            continue
        # La última etapa de Recepción es la caja armada esperando el despacho (igual que en
        # `servicios.listo_para_despachar`): ahí nadie está demorando el trabajo.
        ultima = e is filas[-1] and e['rol'] == Rol.RECEPCION
        paso = Paso(
            caso=pieza.caso,
            nombre=e['nombre'],
            rol=e['rol'],
            orden=e['orden'],
            tipo='consultorio' if e['en_consultorio'] else 'despacho' if ultima else 'interna',
            dias=e['dias'],
            inicio=e['inicio'],
            iniciada=e['iniciada_en'],
            fin=e['fin'],
            vence=e['vence'],
            quien=e['iniciada_por'] or e['hecha_por'],
            estado=e['estado'],
        )
        _repartir(paso, pedido.bloqueos, jornada, ahora)
        pieza.partes.update(paso.partes)
        # Una etapa arranca cuando termina la anterior. Si hay un hueco es que el trabajo volvió
        # atrás (`servicios._volver`) y lo que se había hecho se perdió.
        hueco = paso.desde - (anterior if anterior is not None else jornada.pos(pedido.creado))
        if hueco > 0.01:
            pieza.partes['rehacer'] += hueco
        anterior = paso.hasta
        pieza.pasos.append(paso)
    if pedido.entregado is not None and anterior is not None:
        # De la última etapa hasta que salió: también es espera del despacho.
        pieza.partes['despacho'] += max(jornada.pos(pedido.entregado) - anterior, 0)


# --- Los indicadores ------------------------------------------------------------------------------


def _titulares(pedidos, reclamos, desde, hasta):
    """Los números de arriba, para el período y para el anterior (así se sabe si mejora)."""
    entregados = [p for p in pedidos if p.entregado is not None and desde <= p.entregado < hasta]
    dias = [p.dias for p in entregados]
    con_fecha = [p for p in entregados if p.a_tiempo is not None]
    partes = Counter()
    for p in entregados:
        for pieza in p.piezas:
            partes.update({k: pieza.partes[k] for k in PARTES})
    vueltas = sum(1 for r in reclamos if desde <= r['creado'] < hasta)
    return {
        'ingresados': sum(1 for p in pedidos if desde <= p.creado < hasta),
        'entregados': len(entregados),
        'dias_mediana': _redondo(median(dias)) if dias else None,
        'dias_p85': _redondo(_percentil(dias, 0.85)) if dias else None,
        'a_tiempo': _parte(sum(1 for p in con_fecha if p.a_tiempo), len(con_fecha)),
        'trabajando': _parte(partes['trabajo'], sum(partes.values())),
        'reclamos': vueltas,
        'reclamos_parte': _parte(vueltas, len(entregados)),
    }


def _semanas(pedidos, desde, ahora, zona):
    """Semana por semana (solo las completas: una a medias parece una caída)."""
    primero = desde.astimezone(zona).date()
    lunes = primero + timedelta(days=(7 - primero.weekday()) % 7)
    hoy = ahora.astimezone(zona).date()
    semanas = []
    while lunes + timedelta(days=7) <= hoy - timedelta(days=hoy.weekday()):
        semanas.append(lunes)
        lunes += timedelta(days=7)
    grupos = {s: {'entran': 0, 'salen': [], 'pasos': [0, 0]} for s in semanas}

    def de(momento):
        dia = momento.astimezone(zona).date()
        return grupos.get(dia - timedelta(days=dia.weekday()))

    for p in pedidos:
        if (g := de(p.creado)) is not None:
            g['entran'] += 1
        if p.entregado is not None and (g := de(p.entregado)) is not None:
            g['salen'].append(p)
        for pieza in p.piezas:
            for paso in pieza.pasos:
                if paso.fin is not None and paso.tipo == 'interna' and (g := de(paso.fin)) is not None:
                    g['pasos'][0] += 1
                    g['pasos'][1] += paso.iniciada is not None
    filas = []
    for semana, g in grupos.items():
        con_fecha = [p for p in g['salen'] if p.a_tiempo is not None]
        filas.append(
            {
                'semana': semana,
                'entran': g['entran'],
                'salen': len(g['salen']),
                'dias_mediana': _redondo(median(p.dias for p in g['salen'])) if g['salen'] else None,
                'a_tiempo': _parte(sum(1 for p in con_fecha if p.a_tiempo), len(con_fecha)),
                'con_detalle': _parte(g['pasos'][1], g['pasos'][0]),
            }
        )
    return filas


def _reparto(pedidos, desde, jornada):
    """En qué se fue el tiempo de los trabajos entregados, en promedio y sumando el total."""
    partes, n = Counter(), 0
    for p in pedidos:
        if p.entregado is None or p.entregado < desde:
            continue
        for pieza in p.piezas:
            partes.update({k: pieza.partes[k] for k in PARTES})
            n += 1
    total = sum(partes.values())
    return {
        'trabajos': n,
        'dias': _redondo(jornada.dias(total / n)) if n else None,
        'partes': [
            {'parte': k, 'horas': round(partes[k] / n, 1) if n else 0, 'proporcion': _parte(partes[k], total) or 0}
            for k in PARTES
        ],
    }


def _etapas_antes(pedidos, antes, desde):
    """Lo que esperó y se trabajó cada etapa en el período anterior, si hay con qué comparar."""
    grupos = defaultdict(list)
    for p in pedidos:
        if p.estado == Caso.Estado.CANCELADO:
            continue
        for pieza in p.piezas:
            for paso in pieza.pasos:
                if paso.tipo == 'interna' and paso.iniciada and paso.fin and antes <= paso.fin < desde:
                    grupos[paso.nombre].append(paso.partes)
    return {
        nombre: {'fila': _prom([x['fila'] for x in partes]), 'trabajo': _prom([x['trabajo'] for x in partes])}
        for nombre, partes in grupos.items()
        if len(partes) >= MINIMO
    }


def _etapas(pedidos, desde, nombres, jornada, anteriores):
    """Cada etapa: cuánto espera en la fila, cuánto se trabaja, quién la hace y cómo está ahora."""
    grupos = defaultdict(lambda: {'hechas': [], 'fila': 0, 'mano': 0, 'ordenes': [], 'roles': Counter()})
    for p in pedidos:
        if p.estado == Caso.Estado.CANCELADO:
            continue
        for pieza in p.piezas:
            for paso in pieza.pasos:
                if paso.tipo != 'interna':
                    continue
                en_curso = paso.estado == EtapaTrabajo.Estado.EN_CURSO
                if not en_curso and (paso.fin is None or paso.fin < desde):
                    continue
                g = grupos[paso.nombre]
                g['ordenes'].append(paso.orden)
                g['roles'][paso.rol] += 1
                if en_curso:
                    if not p.frenado:
                        g['mano' if paso.iniciada else 'fila'] += 1
                else:
                    g['hechas'].append(paso)
    filas = []
    for nombre, g in grupos.items():
        hechas = g['hechas']
        medidas = [p for p in hechas if p.iniciada is not None]
        con_plazo = [p for p in hechas if p.vence is not None]
        quienes = Counter(nombres[p.quien] for p in hechas if p.quien in nombres)
        principal = quienes.most_common(1)[0] if quienes else None
        rol = g['roles'].most_common(1)[0][0]
        filas.append(
            {
                'nombre': nombre,
                'rol': rol,
                'rol_nombre': Rol(rol).label,
                'terminadas': len(hechas),
                'medidas': len(medidas),
                'fila_prom': _redondo(_prom([p.partes['fila'] for p in medidas])),
                'trabajo_prom': _redondo(_prom([p.partes['trabajo'] for p in medidas])),
                'fila_antes': _redondo(anteriores.get(nombre, {}).get('fila')),
                'trabajo_antes': _redondo(anteriores.get(nombre, {}).get('trabajo')),
                'fila_p85': _redondo(_percentil([p.partes['fila'] for p in medidas], 0.85)) if medidas else None,
                'fila_total': round(sum(p.partes['fila'] for p in medidas), 1),
                'dias_previstos': _redondo(_prom([p.dias for p in hechas])),
                'dias_reales': _redondo(_prom([jornada.dias(p.hasta - p.desde) for p in hechas])),
                'fuera_de_plazo': _parte(sum(1 for p in con_plazo if p.fin > p.vence), len(con_plazo)),
                'en_fila': g['fila'],
                'en_mano': g['mano'],
                'personas': len(quienes),
                'principal': principal[0] if principal else None,
                'principal_parte': _parte(principal[1], sum(quienes.values())) if principal else None,
                '_orden': _prom(g['ordenes']),
            }
        )
    espera = sum(f['fila_total'] for f in filas)
    for f in filas:
        f['parte_de_la_espera'] = _parte(f['fila_total'], espera) or 0
    filas.sort(key=lambda f: (f['_orden'], f['nombre']))
    for f in filas:
        del f['_orden']
    return filas


def _roles(pedidos, miembros, desde, ahora, jornada):
    """Qué tan ocupada estuvo la gente de cada rol. Las horas de quien cubre varios roles se
    reparten en partes iguales, y nadie cuenta desde antes de haber entrado al laboratorio.

    Lo que se cerró sin tocar "Iniciar" también llevó trabajo: se suma con lo que lleva esa etapa en
    promedio. Sin eso la gente parecería más libre de lo que está, y el tablero diría "hay manos"
    justo donde faltan."""
    # Si el laboratorio empezó a usar el sistema a mitad del período, los días previos no son ocio.
    primer_paso = min((paso.inicio for p in pedidos for pieza in p.piezas for paso in pieza.pasos), default=ahora)
    arranque = jornada.pos(max(desde, primer_paso))
    final = jornada.pos(ahora)
    trabajado, fila = defaultdict(list), Counter()
    medidas, sin_iniciar = defaultdict(list), Counter()
    for p in pedidos:
        for pieza in p.piezas:
            for paso in pieza.pasos:
                if paso.tipo != 'interna' or paso.hasta <= arranque:
                    continue
                if paso.fin is not None:
                    if paso.iniciada is not None:
                        medidas[paso.nombre].append(paso.partes['trabajo'])
                    else:
                        sin_iniciar[paso.rol, paso.nombre] += 1
                for a, b, parte in paso.tramos:
                    a = max(a, arranque)
                    if b <= a:
                        continue
                    if parte == 'trabajo':
                        trabajado[paso.quien, paso.rol].append((a, b))
                    elif parte == 'fila':
                        fila[paso.rol] += b - a
    filas = []
    for rol in ROLES:
        personas, disponibles, ocupadas = 0, 0.0, 0.0
        for m in miembros:
            suyos = [r for r in m.roles if r in ROLES]
            if rol.value not in suyos:
                continue
            personas += 1
            disponibles += max(final - max(arranque, jornada.pos(m.creado)), 0) / len(suyos)
            ocupadas += _union(trabajado[m.pk, rol.value])
        estimadas = sum(n * (_prom(medidas[nombre]) or 0) for (de, nombre), n in sin_iniciar.items() if de == rol)
        ocupadas += estimadas if personas else 0
        filas.append(
            {
                'rol': rol.value,
                'nombre': rol.label,
                'personas': personas,
                'horas_disponibles': round(disponibles),
                'horas_trabajadas': round(ocupadas),
                'horas_estimadas': round(estimadas),
                # Más de 100 % solo puede salir de la estimación.
                'ocupacion': _parte(min(ocupadas, disponibles), disponibles),
                'fila_total': round(fila[rol.value]),
            }
        )
    return filas


def _cobertura(pedidos, miembros, etapas, desde):
    """Quién hace cada etapa. Sirve para ver de quién depende el laboratorio y a quién enseñarle."""
    hechas = Counter(
        (paso.nombre, paso.quien)
        for p in pedidos
        for pieza in p.piezas
        for paso in pieza.pasos
        if paso.tipo == 'interna' and paso.fin is not None and paso.fin >= desde
    )
    personas = [m for m in miembros if any(hechas[e['nombre'], m.pk] for e in etapas) or set(m.roles) & set(ROLES)]
    return {
        'etapas': [e['nombre'] for e in etapas],
        'personas': [
            {
                'nombre': m.usuario.nombre_visible,
                'roles': [Rol(r).label for r in m.roles if r in ROLES],
                'hechas': [hechas[e['nombre'], m.pk] for e in etapas],
            }
            for m in personas
        ],
    }


def _grupo(pedidos, con_reclamo, con_pedido):
    """Los mismos números para cualquier corte (tipo de trabajo, cómo entró, odontólogo)."""
    dias = [p.dias for p in pedidos]
    con_fecha = [p for p in pedidos if p.a_tiempo is not None]
    prometidos = [p.dias_prometidos for p in con_fecha if p.dias_prometidos is not None]
    return {
        'entregados': len(pedidos),
        'dias_mediana': _redondo(median(dias)) if dias else None,
        'dias_p85': _redondo(_percentil(dias, 0.85)) if dias else None,
        'dias_prometidos': _redondo(median(prometidos)) if prometidos else None,
        'a_tiempo': _parte(sum(1 for p in con_fecha if p.a_tiempo), len(con_fecha)),
        'tarde': sum(1 for p in con_fecha if not p.a_tiempo),
        'con_pedido': _parte(sum(1 for p in pedidos if p.id in con_pedido), len(pedidos)),
        'con_reclamo': _parte(sum(1 for p in pedidos if p.id in con_reclamo), len(pedidos)),
    }


def _plazos(entregados):
    """Qué parte salió en 1, 2, 3… días hábiles. Con esto la pantalla deja probar un plazo."""
    dias = sorted(p.dias for p in entregados)
    if not dias:
        return []
    ultimo = min(ceil(dias[-1]) or 1, PLAZO_MAXIMO)
    return [_parte(sum(1 for d in dias if d <= n), len(dias)) for n in range(1, ultimo + 1)]


def _mayor_espera(pedidos):
    esperas = Counter()
    for p in pedidos:
        for pieza in p.piezas:
            for paso in pieza.pasos:
                esperas[paso.nombre] += paso.partes['fila']
    nombre, horas = max(esperas.items(), key=lambda x: x[1], default=(None, 0))
    return nombre if horas > 0 else None


def _tipos(entregados, familias, con_reclamo, con_pedido, por_item):
    """Por tipo de trabajo; con un tipo elegido, por cada trabajo de ese tipo."""
    grupos = defaultdict(list)
    for p in entregados:
        if p.piezas:
            primera = p.piezas[0]
            grupos[(primera.familia, primera.item_nombre if por_item else None)].append(p)
    filas = [
        {
            'familia': familia,
            'nombre': item or familias[familia].nombre,
            'color': familias[familia].color,
            'mayor_espera': _mayor_espera(casos),
            'plazos': _plazos(casos),
            **_grupo(casos, con_reclamo, con_pedido),
        }
        for (familia, item), casos in grupos.items()
    ]
    filas.sort(key=lambda f: (-f['entregados'], f['nombre']))
    return filas


def _entradas(entregados, con_escaneo, con_reclamo, con_pedido):
    """Escaneo contra impresión: lo que cambia cuando el pedido entra digital. Es una comparación,
    no una prueba: los que mandan escaneo también pueden pedir otros trabajos."""
    grupos = {'escaneo': [], 'impresion': []}
    for p in entregados:
        if p.id in con_escaneo:
            grupos['escaneo'].append(p)
        elif p.impresion:
            grupos['impresion'].append(p)
    return [{'como': k, **_grupo(v, con_reclamo, con_pedido)} for k, v in grupos.items()]


def _odontologos(pedidos, entregados, nombres, reclamos, con_reclamo, con_pedido, con_cambio, desde):
    ingresados, salieron, espera = Counter(), defaultdict(list), Counter()
    pidieron, cambiaron = Counter(), Counter()
    for p in pedidos:
        if p.creado >= desde:
            ingresados[p.profesional] += 1
            pidieron[p.profesional] += p.id in con_pedido
            cambiaron[p.profesional] += p.id in con_cambio
        for pieza in p.piezas:
            for paso in pieza.pasos:
                if (paso.fin or paso.inicio) >= desde:
                    espera[p.profesional] += paso.partes['_pedido']
    for p in entregados:
        salieron[p.profesional].append(p)
    por_caso = {p.id: p.profesional for p in pedidos}
    vueltas = Counter(por_caso.get(r['caso']) for r in reclamos if r['creado'] >= desde)
    total = sum(ingresados.values())
    filas = []
    for pk, casos in ingresados.items():
        g = _grupo(salieron[pk], con_reclamo, con_pedido)
        filas.append(
            {
                'id': pk,
                'nombre': nombres.get(pk, ''),
                'casos': casos,
                'parte': _parte(casos, total),
                'dias_mediana': g['dias_mediana'],
                'a_tiempo': g['a_tiempo'],
                'con_pedido': _parte(pidieron[pk], casos),
                'con_cambio': _parte(cambiaron[pk], casos),
                'reclamos': vueltas[pk],
                'espera_horas': round(espera[pk], 1),
            }
        )
    filas.sort(key=lambda f: (-f['casos'], f['nombre']))
    return {
        'total': len(filas),
        'cinco_primeros': _parte(sum(f['casos'] for f in filas[:5]), total),
        'filas': filas,
    }


def _retrasos(entregados):
    """Por qué salió tarde cada caso: la espera más larga que tuvo. Es lo que había para recortar."""
    tarde = [p for p in entregados if p.a_tiempo is False]
    causas = Counter()
    for p in tarde:
        esperas = Counter()
        for pieza in p.piezas:
            esperas['rehacer', 'Se rehízo'] += pieza.partes['rehacer']
            for paso in pieza.pasos:
                esperas['fila', f'Fila de {paso.nombre}'] += paso.partes['fila']
                esperas['sin_detalle', 'Sin detalle'] += paso.partes['sin_detalle']
                esperas['odontologo', 'Respuesta del odontólogo'] += paso.partes['_pedido']
                esperas['frenado', 'Caso en pausa'] += paso.partes['_pausa']
                esperas['frenado', 'Cambio sin leer'] += paso.partes['_cambio']
                if paso.tipo == 'consultorio':
                    esperas['odontologo', 'Prueba en el consultorio'] += paso.partes['odontologo']
                elif paso.tipo == 'despacho':
                    esperas['despacho', 'Listo, esperando salir'] += paso.partes['despacho']
        if esperas and max(esperas.values()) > 0:
            causas[max(esperas, key=esperas.get)] += 1
    return {
        'tarde': len(tarde),
        'entregados': sum(1 for p in entregados if p.a_tiempo is not None),
        'causas': [{'parte': parte, 'nombre': nombre, 'casos': n} for (parte, nombre), n in causas.most_common()],
    }


def _contar(contador, tope=8):
    return [{'nombre': k, 'cantidad': n} for k, n in sorted(contador.items(), key=lambda x: (-x[1], x[0]))[:tope]]


#: Cómo se nombra cada dato de la ficha cuando cambia.
_CAMPOS = {
    'piezas': 'Pieza',
    'arcada': 'Arcada',
    'material': 'Material',
    'color': 'Color',
    'soporte': 'Muñón o implante',
    'implante_marca': 'Marca del implante',
    'implante_diametro': 'Diámetro del implante',
    'implante_conexion': 'Conexión del implante',
    'observaciones': 'Indicaciones',
}


def _problemas(laboratorio, ids, desde, entregados, pedidos, reclamos):
    eventos = list(
        Evento.objects.filter(
            laboratorio=laboratorio, accion__in=['problema_reportado', 'cambio_registrado'], cuando__gte=desde
        ).values_list('accion', 'objeto_id', 'despues')
    )
    en_etapa, campos = Counter(), Counter()
    for accion, objeto, despues in eventos:
        if objeto not in ids:
            continue
        if accion == 'problema_reportado':
            en_etapa[(despues or {}).get('etapa') or 'Sin etapa'] += 1
        else:
            campos.update({_CAMPOS.get(c['campo'], c['campo']) for c in (despues or {}).get('cambios', [])})
    faltas, revisados = Counter(), set()
    for caso, items in RevisionTecnica.objects.filter(caso__laboratorio=laboratorio, creado__gte=desde).values_list(
        'caso', 'items'
    ):
        if str(caso) in ids:
            revisados.add(caso)
            faltas.update({i['texto'] for i in items if i['marca'] == RevisionTecnica.Marca.FALTA})
    del_periodo = [r for r in reclamos if r['creado'] >= desde]
    rehechos = [
        c
        for c in ConfirmacionLectura.objects.filter(
            revision__caso__laboratorio=laboratorio, rehacer=True, creado__gte=desde
        ).values_list('revision__caso', flat=True)
        if str(c) in ids
    ]
    return {
        'retrasos': _retrasos(entregados),
        'reclamos': {
            'total': len(del_periodo),
            'rehechos': sum(1 for r in del_periodo if r['caso_rehecho']),
            'por_motivo': _contar(Counter(r['motivo'] for r in del_periodo)),
        },
        'faltantes': {'revisados': len(revisados), 'puntos': _contar(faltas)},
        'cambios': _contar(campos),
        'en_produccion': _contar(en_etapa),
        'rehechos': len(rehechos),
        'cancelados': sum(1 for p in pedidos if p.estado == Caso.Estado.CANCELADO and p.creado >= desde),
    }


def _ejemplo(entregados, familias, nombres, profesionales, jornada, laboratorio):
    """La historia completa de un caso que ya salió, para ver qué se puede reconstruir. Se elige el
    último con todas sus etapas medidas y, si hay, uno donde hubo que esperar al odontólogo."""

    def completo(p):
        return len(p.piezas) == 1 and all(
            x.iniciada or x.tipo != 'interna' for x in p.piezas[0].pasos
        ) and len(p.piezas[0].pasos) > 3  # fmt: skip

    candidatos = sorted((p for p in entregados if completo(p)), key=lambda p: p.entregado, reverse=True)
    elegido = next((p for p in candidatos if p.bloqueos), candidatos[0] if candidatos else None)
    if elegido is None:
        return None
    pieza, origen = elegido.piezas[0], jornada.pos(elegido.creado)
    return {
        'caso': elegido.id,
        'codigo': f'{familias[pieza.familia].letra}-{elegido.numero:04d}',
        'item': pieza.item_nombre,
        'profesional': profesionales.get(elegido.profesional, ''),
        'ingreso': elegido.creado,
        'entrega': elegido.entregado,
        'a_tiempo': elegido.a_tiempo,
        'horas': round(jornada.pos(elegido.entregado) - origen, 1),
        'movimientos': Evento.objects.filter(laboratorio=laboratorio, objeto_id=str(elegido.id)).count(),
        'bloqueos': [
            {'desde': round(a - origen, 2), 'hasta': round(b - origen, 2), 'parte': _FRENOS[tipo]}
            for a, b, tipo in elegido.bloqueos
            if b > a
        ],
        'etapas': [
            {
                'nombre': paso.nombre,
                'quien': nombres.get(paso.quien) if paso.tipo == 'interna' else None,
                'fin': paso.fin,
                'tramos': [
                    {'desde': round(a - origen, 2), 'hasta': round(b - origen, 2), 'parte': parte}
                    for a, b, parte in paso.tramos
                ],
            }
            for paso in pieza.pasos
        ],
    }


def _trazabilidad(laboratorio, pedidos, entregados, desde, familias, nombres, profesionales, jornada):
    ids = {str(p.id) for p in pedidos}
    movimientos = Counter(
        o
        for o in Evento.objects.filter(laboratorio=laboratorio, objeto_tipo='caso', cuando__gte=desde).values_list(
            'objeto_id', flat=True
        )
        if o in ids
    )
    hechas = [
        paso
        for p in pedidos
        for pieza in p.piezas
        for paso in pieza.pasos
        if paso.tipo == 'interna' and paso.fin is not None and paso.fin >= desde
    ]
    lecturas = []
    sin_leer = 0
    registrados = {}
    for objeto, accion, cuando in (
        Evento.objects.filter(
            laboratorio=laboratorio, accion__in=['cambio_registrado', 'cambio_confirmado'], cuando__gte=desde
        )
        .order_by('cuando')
        .values_list('objeto_id', 'accion', 'cuando')
    ):
        if objeto not in ids:
            continue
        if accion == 'cambio_registrado':
            registrados.setdefault(objeto, cuando)
        elif objeto in registrados:
            lecturas.append(jornada.pos(cuando) - jornada.pos(registrados.pop(objeto)))
    sin_leer = len(registrados)
    archivos = Archivo.objects.filter(laboratorio=laboratorio, estado=Archivo.Estado.LISTO, creado__gte=desde)
    return {
        'movimientos': sum(movimientos.values()),
        'movimientos_por_caso': _redondo(_prom(list(movimientos.values()))),
        'etapas': len(hechas),
        'con_responsable': _parte(sum(1 for x in hechas if x.quien is not None), len(hechas)),
        'con_detalle': _parte(sum(1 for x in hechas if x.iniciada is not None), len(hechas)),
        'cambios': {
            'leidos': len(lecturas),
            'sin_leer': sin_leer,
            'horas_hasta_leer': _redondo(median(lecturas)) if lecturas else None,
        },
        'archivos': sum(1 for c in archivos.values_list('caso', flat=True) if str(c) in ids),
        'ejemplo': _ejemplo(entregados, familias, nombres, profesionales, jornada, laboratorio),
    }


# --- Todo junto -----------------------------------------------------------------------------------


def indicadores(laboratorio, periodo='90', familia=None, ahora=None):
    from catalogo.models import Familia
    from directorio.models import Profesional
    from reclamos.models import Reclamo

    ahora = ahora or timezone.now()
    largo = timedelta(days=PERIODOS[periodo])
    desde, antes = ahora - largo, ahora - 2 * largo
    todos, jornada = _leer(laboratorio, antes, ahora)
    for p in todos:
        if p.prometida is not None:
            limite = datetime.combine(p.prometida, laboratorio.fin_de_jornada, tzinfo=jornada.zona)
            # Lo prometido puede caer después de hoy: el eje llega hasta hoy, así que se arma aparte.
            p.dias_prometidos = _habiles_entre(p.creado.astimezone(jornada.zona).date(), limite.date(), laboratorio)
    # La gente trabaja para todos los tipos: la ocupación se mide siempre con todo el laboratorio.
    pedidos = todos if familia is None else [p for p in todos if any(x.familia == familia for x in p.piezas)]

    familias = {f.pk: f for f in Familia.objects.filter(laboratorio=laboratorio)}
    miembros = list(
        Membresia.objects.filter(laboratorio=laboratorio, activa=True, tipo=Membresia.Tipo.EQUIPO)
        .select_related('usuario')
        .order_by('usuario__nombre', 'usuario__apellido')
    )
    nombres = {
        m.pk: m.usuario.nombre_visible
        for m in Membresia.objects.filter(laboratorio=laboratorio).select_related('usuario')
    }
    profesionales = {p.pk: p.nombre_completo for p in Profesional.objects.filter(laboratorio=laboratorio)}
    ids = {p.id for p in pedidos}
    reclamos = [
        r
        for r in Reclamo.objects.filter(laboratorio=laboratorio, creado__gte=antes).values(
            'caso', 'motivo', 'creado', 'caso_rehecho'
        )
        if familia is None or r['caso'] in ids
    ]
    con_reclamo = {r['caso'] for r in reclamos}
    con_pedido = set(
        RevisionTecnica.objects.filter(
            caso__laboratorio=laboratorio, decision=RevisionTecnica.Decision.PEDIR
        ).values_list('caso', flat=True)
    )
    con_escaneo = set(
        VersionEscaneo.objects.filter(caso__laboratorio=laboratorio, origen=VersionEscaneo.Origen.INICIAL).values_list(
            'caso', flat=True
        )
    )
    con_cambio = set(Caso.objects.filter(laboratorio=laboratorio, version_ficha__gt=1).values_list('id', flat=True))

    entregados = [p for p in pedidos if p.entregado is not None and p.entregado >= desde]
    etapas = _etapas(pedidos, desde, nombres, jornada, _etapas_antes(pedidos, antes, desde))
    roles = _roles(todos, miembros, desde, ahora, jornada)
    titulares = _titulares(pedidos, reclamos, desde, ahora)
    reparto = _reparto(pedidos, desde, jornada)
    tipos = _tipos(entregados, familias, con_reclamo, con_pedido, familia is not None)
    problemas = _problemas(laboratorio, {str(i) for i in ids}, desde, entregados, pedidos, reclamos)
    previos = _titulares(pedidos, reclamos, antes, desde)
    return {
        'periodo': periodo,
        'familia': familia,
        'desde': desde,
        'calculado': ahora,
        'simulado': Evento.objects.filter(laboratorio=laboratorio, accion='historia_simulada').exists(),
        'horas_por_dia': round(jornada.horas_por_dia, 1),
        'familias': [
            {'id': f['id'], 'nombre': f['nombre']}
            for f in Familia.objects.filter(laboratorio=laboratorio, activa=True)
            .annotate(casos=Count('items__trabajos'))
            .filter(casos__gt=0)
            .values('id', 'nombre')
        ],
        'titulares': titulares,
        # Sin historia suficiente del período anterior no hay con qué comparar.
        'previos': previos if previos['entregados'] >= MINIMO else None,
        'plazos': _plazos(entregados),
        'semanas': _semanas(pedidos, desde, ahora, jornada.zona),
        'reparto': reparto,
        'etapas': etapas,
        'roles': roles,
        'cobertura': _cobertura(pedidos, miembros, etapas, desde),
        'tipos': tipos,
        'entradas': _entradas(entregados, con_escaneo, con_reclamo, con_pedido),
        'odontologos': _odontologos(
            pedidos, entregados, profesionales, reclamos, con_reclamo, con_pedido, con_cambio, desde
        ),
        'problemas': problemas,
        'trazabilidad': _trazabilidad(
            laboratorio, pedidos, entregados, desde, familias, nombres, profesionales, jornada
        ),
    }


def _habiles_entre(desde, hasta, laboratorio):
    """Días hábiles que se prometieron: de que entró a la fecha prometida."""
    feriados = set(laboratorio.feriados)
    return sum(1 for i in range(1, (hasta - desde).days + 1) if es_habil(desde + timedelta(days=i), feriados))
