"""
Qué puede hacer cada rol, en un solo lugar (docs/13-plan-de-trabajo.md §4).

Las vistas preguntan `puede(membresia, Accion.X)`; nunca miran el rol a mano. Una acción
que no está en `_PERMISOS` no la puede hacer nadie: una vista nueva que pregunta por algo
mal escrito nace cerrada, no abierta. Todos los del equipo leen todo el caso; los roles
solo deciden lo que se puede CAMBIAR.

Las reglas que dependen del objeto (quién avanza una etapa; en la S7, quién confirma la
lectura de un cambio) también viven acá, no en las vistas.
"""

from enum import StrEnum

from django.shortcuts import get_object_or_404
from rest_framework.exceptions import PermissionDenied

from .models import Rol


class Accion(StrEnum):
    CREAR_CASO = 'crear_caso'
    REGISTRAR_CAMBIO = 'registrar_cambio'
    REVISAR = 'revisar'
    DISENAR = 'disenar'
    AVANZAR_PRODUCCION = 'avanzar_produccion'
    CONTROLAR = 'controlar'
    REASIGNAR = 'reasignar'
    ENTREGAR = 'entregar'
    CANCELAR_CASO = 'cancelar_caso'
    PAUSAR_CASO = 'pausar_caso'
    MARCAR_URGENTE = 'marcar_urgente'
    QUITAR_URGENTE = 'quitar_urgente'
    COMENTAR = 'comentar'
    GESTIONAR_EQUIPO = 'gestionar_equipo'
    GESTIONAR_CATALOGO = 'gestionar_catalogo'
    GESTIONAR_CLIENTES = 'gestionar_clientes'
    VER_AUDITORIA = 'ver_auditoria'
    VER_TABLERO = 'ver_tablero'
    VER_DESPACHO = 'ver_despacho'
    CAMBIAR_FECHA = 'cambiar_fecha'
    CONFIGURAR_LABORATORIO = 'configurar_laboratorio'
    VER_PERFILES = 'ver_perfiles'
    USAR_PIZARRON = 'usar_pizarron'
    VER_HOY = 'ver_hoy'
    VER_PRIORIDADES = 'ver_prioridades'
    CAMBIAR_PRIORIDAD_ODONTOLOGO = 'cambiar_prioridad_odontologo'
    EDITAR_NOTA_INTERNA = 'editar_nota_interna'
    REGISTRAR_RECLAMO = 'registrar_reclamo'
    PLANIFICAR_DIA = 'planificar_dia'
    VER_PLANES = 'ver_planes'
    VER_CUMPLIMIENTO = 'ver_cumplimiento'
    SUMAR_COLABORADOR = 'sumar_colaborador'


_REC, _REV, _CAD, _PROD = Rol.RECEPCION, Rol.REVISION, Rol.CAD, Rol.PRODUCCION
_CTRL, _SUP, _ADM, _TELE = Rol.CONTROL, Rol.SUPERVISION, Rol.ADMINISTRACION, Rol.PANTALLA
_TODO_EL_EQUIPO = frozenset({_REC, _REV, _CAD, _PROD, _CTRL, _SUP})

#: Acción → roles que la pueden hacer. Supervisión cubre a cualquiera que falte (por
#: eso aparece en casi todo); Administración configura el sistema pero no toca casos.
_PERMISOS: dict[Accion, frozenset[str]] = {
    Accion.CREAR_CASO: frozenset({_REC, _SUP}),
    Accion.REGISTRAR_CAMBIO: frozenset({_REC, _SUP}),
    Accion.REVISAR: frozenset({_REV, _SUP}),
    Accion.DISENAR: frozenset({_CAD}),
    Accion.AVANZAR_PRODUCCION: frozenset({_PROD, _SUP}),
    Accion.CONTROLAR: frozenset({_CTRL, _SUP}),
    Accion.REASIGNAR: frozenset({_SUP}),
    Accion.ENTREGAR: frozenset({_REC, _SUP}),
    Accion.CANCELAR_CASO: frozenset({_REC, _SUP}),
    Accion.PAUSAR_CASO: frozenset({_REC, _SUP}),
    # Urgente (S14e): lo marca quien recibe el pedido; sacar la marca es de Supervisión, que es
    # quien reordena el taller.
    Accion.MARCAR_URGENTE: frozenset({_REC, _SUP}),
    Accion.QUITAR_URGENTE: frozenset({_SUP}),
    Accion.COMENTAR: _TODO_EL_EQUIPO,
    Accion.GESTIONAR_EQUIPO: frozenset({_ADM}),
    Accion.GESTIONAR_CATALOGO: frozenset({_ADM}),
    Accion.GESTIONAR_CLIENTES: frozenset({_ADM, _REC}),
    Accion.VER_AUDITORIA: frozenset({_ADM, _SUP}),
    Accion.VER_TABLERO: frozenset({_SUP}),
    Accion.VER_DESPACHO: frozenset({_REC, _SUP}),
    Accion.CAMBIAR_FECHA: frozenset({_SUP}),
    Accion.CONFIGURAR_LABORATORIO: frozenset({_ADM}),
    Accion.VER_PERFILES: _TODO_EL_EQUIPO | {_ADM},
    # El pizarrón lo carga todo el equipo; "Hoy" lo mira el equipo y la pantalla de la tele.
    Accion.USAR_PIZARRON: _TODO_EL_EQUIPO,
    Accion.VER_HOY: _TODO_EL_EQUIPO | {_TELE},
    # La cola de prioridades ("qué hago primero") la mira todo el equipo.
    Accion.VER_PRIORIDADES: _TODO_EL_EQUIPO,
    # Perfil del odontólogo (S14e): la prioridad reordena el taller, así que la decide Supervisión; la
    # nota interna la escribe quien lo conoce (cualquiera del equipo); el reclamo lo toma quien habla
    # con el odontólogo cuando vuelve una pieza.
    Accion.CAMBIAR_PRIORIDAD_ODONTOLOGO: frozenset({_SUP}),
    Accion.EDITAR_NOTA_INTERNA: _TODO_EL_EQUIPO,
    Accion.REGISTRAR_RECLAMO: frozenset({_REC, _SUP}),
    # Plan del día (S14f): cada uno toma sus etapas y todos ven los planes de todos, para
    # organizarse con lo que viene. Si se cumplió lo ve solo Supervisión: no es un ranking.
    Accion.PLANIFICAR_DIA: _TODO_EL_EQUIPO,
    Accion.VER_PLANES: _TODO_EL_EQUIPO,
    Accion.VER_CUMPLIMIENTO: frozenset({_SUP}),
    # Colaboradores de una etapa (la hacen entre varios): cualquiera del equipo, pero además suma
    # solo el responsable de la etapa o Supervisión, y se sale el colaborador mismo (casos/plan.py).
    Accion.SUMAR_COLABORADOR: _TODO_EL_EQUIPO,
}


def puede(membresia, accion: str) -> bool:
    """La única respuesta a "¿esta persona puede hacer esto en este laboratorio?"."""
    if membresia is None or not membresia.activa or not membresia.laboratorio.activo:
        return False
    try:
        permitidos = _PERMISOS[Accion(accion)]
    except ValueError:
        return False
    return any(rol in permitidos for rol in membresia.roles)


def puede_avanzar_etapa(membresia, etapa) -> bool:
    """Una etapa la avanza quien tiene el rol de esa etapa. Supervisión cubre a cualquiera
    que falte. Las pruebas en el consultorio las cierra Recepción cuando vuelve el trabajo."""
    if membresia is None or not membresia.activa or not membresia.laboratorio.activo:
        return False
    return etapa.rol in membresia.roles or _SUP in membresia.roles


def puede_confirmar_cambio(membresia, roles_que_confirman) -> bool:
    """Un cambio de ficha lo confirma quien tiene el trabajo ahora (el rol de su etapa
    actual), porque es quien tiene que enterarse. Supervisión no lo confirma por otro: si
    nadie lo lee, le llega el aviso (S15), no el botón."""
    if membresia is None or not membresia.activa or not membresia.laboratorio.activo:
        return False
    return any(rol in membresia.roles for rol in roles_que_confirman)


def es_solo_pantalla(membresia) -> bool:
    """La cuenta de la tele: tiene el rol "pantalla" y ningún otro. Quien suma un rol de verdad trabaja."""
    return bool(membresia.roles) and all(rol == _TELE for rol in membresia.roles)


def permisos_de(membresia) -> list[str]:
    """Para que el front esconda lo que no aplica. La decisión real la toma `puede`."""
    return sorted(accion.value for accion in Accion if puede(membresia, accion))


def exigir(membresia, accion: str, mensaje: str = 'Tu rol no puede hacer esto.'):
    if not puede(membresia, accion):
        raise PermissionDenied(mensaje)


class LaboratorioScopedMixin:
    """
    Para toda vista que toca datos de un laboratorio. Es la única barrera contra que un
    laboratorio vea lo de otro: una vista que consulte `Modelo.objects.get(pk=...)` a
    secas reintroduce la fuga. Un objeto de otro laboratorio da 404, igual que uno que
    no existe: no se distingue "existe pero no es tuyo".
    """

    #: Lookup para llegar del modelo al laboratorio ('laboratorio' en los modelos que
    #: heredan de ModeloDeLaboratorio).
    laboratorio_lookup = 'laboratorio'

    #: La cuenta de la tele (solo rol "pantalla") únicamente entra a las vistas que lo declaran.
    #: Es la barrera central: una vista nueva nace cerrada para ella.
    permite_pantalla = False

    def get_membresia(self, request):
        membresia = getattr(request, 'membresia', None)
        if membresia is None:
            # Sin laboratorio no hay con qué filtrar: se corta, nunca "ver todo".
            raise PermissionDenied('Elegí un laboratorio para seguir.')
        if not self.permite_pantalla and es_solo_pantalla(membresia):
            raise PermissionDenied('Esta cuenta es la pantalla del taller: solo muestra el día.')
        return membresia

    def get_laboratorio(self, request):
        return self.get_membresia(request).laboratorio

    def scoped_queryset(self, request, modelo):
        return modelo.objects.filter(**{self.laboratorio_lookup: self.get_laboratorio(request)})

    def get_scoped_object(self, request, modelo, **kwargs):
        return get_object_or_404(self.scoped_queryset(request, modelo), **kwargs)
