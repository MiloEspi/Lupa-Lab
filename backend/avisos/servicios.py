from django.utils import timezone

from .models import Aviso


def avisar_menciones(mensaje, etiquetadas):
    """Un aviso por persona etiquetada. Etiquetarse a uno mismo no avisa: ya lo sabe."""
    Aviso.objects.bulk_create(
        Aviso(
            laboratorio_id=mensaje.caso.laboratorio_id,
            para=m,
            tipo=Aviso.Tipo.MENCION,
            caso=mensaje.caso,
            mensaje=mensaje,
            de=mensaje.autor,
        )
        for m in etiquetadas
        if m.pk != mensaje.autor_id
    )


def marcar_leidos(avisos):
    """Marca como leídos los que todavía no lo estaban; devuelve cuántos cambió."""
    return avisos.filter(leido_en__isnull=True).update(leido_en=timezone.now())
