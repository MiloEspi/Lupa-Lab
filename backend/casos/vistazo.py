"""
Vistazo del caso (S14f, tercera parte): lo que se ve al pasar el mouse por una caja en Mis cajas.
Sirve para reconocer el trabajo sin abrirlo ("ah, es la corona del bruxista de Gómez") y decidir si
tomarlo: qué es, de quién, la última foto, lo último que se habló y por dónde va la ruta.
Solo lee lo que el caso ya guarda. La nota interna del odontólogo no va: se lee solo por `/interno`.
"""

from archivos.models import Archivo
from hilo.models import Mensaje

from .models import EtapaTrabajo


def _nombre(membresia):
    return membresia.usuario.nombre_visible if membresia is not None else None


def _quien(etapa):
    if etapa.estado == EtapaTrabajo.Estado.HECHA:
        return _nombre(etapa.hecha_por)
    return _nombre(etapa.asignada_a or etapa.iniciada_por)


def vistazo(caso):
    foto = caso.archivos.filter(tipo=Archivo.Tipo.FOTO, estado=Archivo.Estado.LISTO).order_by('-creado').first()
    mensaje = (
        caso.mensajes.exclude(tipo=Mensaje.Tipo.SISTEMA).select_related('autor__usuario').order_by('-creado').first()
    )
    trabajos = []
    for trabajo in caso.trabajos.select_related('item__familia').prefetch_related(
        'etapas__asignada_a__usuario', 'etapas__iniciada_por__usuario', 'etapas__hecha_por__usuario'
    ):
        trabajos.append(
            {
                'familia': trabajo.item.familia.nombre,
                'color_familia': trabajo.item.familia.color,
                'item': trabajo.item.nombre,
                'material': trabajo.material,
                'color': trabajo.color,
                'piezas': list((trabajo.piezas or {}).keys()),
                'etapas': [
                    {'nombre': e.nombre, 'estado': e.estado, 'quien': _quien(e), 'compromiso': e.compromiso}
                    for e in sorted(trabajo.etapas.all(), key=lambda e: e.orden)
                ],
            }
        )
    return {
        'caso': caso.pk,
        'codigo': caso.codigo,
        'paciente': caso.paciente,
        'odontologo': str(caso.profesional),
        'prioridad_odontologo': caso.profesional.prioridad,
        'clinica': caso.cliente.razon_social,
        'fecha_prometida': caso.fecha_prometida,
        'hora_despacho': caso.hora_despacho,
        'urgente': caso.urgente,
        'observaciones': caso.observaciones[:280],
        'cambios': caso.version_ficha - 1,
        'llega_impresion': caso.llega_impresion,
        'tiene_escaneo': caso.archivos.filter(tipo=Archivo.Tipo.ESCANEO, estado=Archivo.Estado.LISTO).exists(),
        'foto': f'/api/casos/{caso.pk}/archivos/{foto.pk}/contenido' if foto is not None else None,
        'ultimo_mensaje': {
            'texto': mensaje.texto[:200],
            'autor': _nombre(mensaje.autor),
            'creado': mensaje.creado,
        }
        if mensaje is not None
        else None,
        'trabajos': trabajos,
    }
