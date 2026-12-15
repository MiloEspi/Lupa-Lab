"""
Cómo se pide cada trabajo del catálogo. El tarifario agrupa por cómo se cobra ("Coronas libres de
metal", "Prótesis de nylon"); quien carga un pedido piensa en qué es ("una corona", "una completa").
Esto ubica cada ítem del tarifario en esa otra forma de buscarlo, sin cambiarle el código, la ruta
ni el precio:

- grupo: el primer paso del alta (dientes fijos, removible, implantes, placas, arreglos, consultorio);
- qué es: lo que dice el odontólogo ("Corona", "Puente", "Completa");
- dónde: si lleva una pieza, varias, la arcada o nada.

Es una hipótesis hasta confirmarla con el laboratorio: cada ítem se puede reubicar desde el catálogo.
"""

from django.db import models


class Grupo(models.TextChoices):
    FIJOS = 'fijos', 'Dientes fijos'
    REMOVIBLE = 'removible', 'Prótesis removible'
    IMPLANTES = 'implantes', 'Sobre implantes'
    PLACAS = 'placas', 'Placas y protectores'
    ARREGLOS = 'arreglos', 'Arreglos'
    CONSULTORIO = 'consultorio', 'Para el consultorio'


class Donde(models.TextChoices):
    PIEZA = 'pieza', 'Una pieza'
    PIEZAS = 'piezas', 'Varias piezas'
    ARCADA = 'arcada', 'Una arcada'
    NINGUNO = 'ninguno', 'No lleva pieza'


# Por código exacto primero y después por prefijo: lo primero que coincide gana.
_POR_CODIGO = [
    ('PUE-', Grupo.FIJOS, 'Puente', Donde.PIEZAS),
    ('IMP-COR', Grupo.FIJOS, 'Corona', Donde.PIEZA),
    ('COR-', Grupo.FIJOS, 'Corona', Donde.PIEZA),
    ('CAR-', Grupo.FIJOS, 'Carilla', Donde.PIEZAS),
    ('INC-', Grupo.FIJOS, 'Incrustación', Donde.PIEZA),
    ('PER-', Grupo.FIJOS, 'Perno', Donde.PIEZA),
    ('ACR-COM', Grupo.REMOVIBLE, 'Completa', Donde.ARCADA),
    ('ACR-CIN', Grupo.REMOVIBLE, 'Completa', Donde.ARCADA),
    ('NYL-COM', Grupo.REMOVIBLE, 'Completa', Donde.ARCADA),
    ('NYL-CIN', Grupo.REMOVIBLE, 'Completa', Donde.ARCADA),
    ('ACR-', Grupo.REMOVIBLE, 'Parcial', Donde.PIEZAS),
    ('NYL-', Grupo.REMOVIBLE, 'Parcial', Donde.PIEZAS),
    ('CRO-', Grupo.REMOVIBLE, 'Parcial', Donde.PIEZAS),
    ('PPR-', Grupo.REMOVIBLE, 'Parcial', Donde.PIEZAS),
    ('HIB-', Grupo.IMPLANTES, 'Híbrida', Donde.ARCADA),
    ('PRO-HIB', Grupo.IMPLANTES, 'Híbrida', Donde.ARCADA),
    ('IMP-BAR', Grupo.IMPLANTES, 'Barra', Donde.ARCADA),
    ('IMP-CBA', Grupo.IMPLANTES, 'Barra', Donde.ARCADA),
    ('TIT-BAR', Grupo.IMPLANTES, 'Barra', Donde.ARCADA),
    ('IMP-PRO', Grupo.IMPLANTES, 'Sobredentadura', Donde.ARCADA),
    ('IMP-CUB', Grupo.CONSULTORIO, 'Cubeta', Donde.ARCADA),
    ('IMP-LLA', Grupo.CONSULTORIO, 'Llave de comprobación', Donde.ARCADA),
    ('IMP-', Grupo.IMPLANTES, 'Pilar o UCLA', Donde.PIEZA),
    ('TIT-', Grupo.IMPLANTES, 'Pilar o UCLA', Donde.PIEZA),
    ('PLA-BLA', Grupo.PLACAS, 'Placa de blanqueamiento', Donde.ARCADA),
    ('PLA-PRO', Grupo.PLACAS, 'Protector bucal', Donde.ARCADA),
    ('PLA-', Grupo.PLACAS, 'Placa', Donde.ARCADA),
    ('REP-REB', Grupo.ARREGLOS, 'Rebasado', Donde.NINGUNO),
    ('REP-DIE', Grupo.ARREGLOS, 'Agregado de diente', Donde.NINGUNO),
    ('REP-RET', Grupo.ARREGLOS, 'Agregado de retenedor', Donde.NINGUNO),
    ('REP-', Grupo.ARREGLOS, 'Reparación', Donde.NINGUNO),
    ('ROD-', Grupo.CONSULTORIO, 'Rodete de registro', Donde.ARCADA),
    ('3D-MOD', Grupo.CONSULTORIO, 'Modelos', Donde.NINGUNO),
    ('3D-ENC', Grupo.CONSULTORIO, 'Encerado de diagnóstico', Donde.NINGUNO),
    ('3D-GUI', Grupo.CONSULTORIO, 'Guía quirúrgica', Donde.NINGUNO),
    ('3D-MA', Grupo.CONSULTORIO, 'Maqueta', Donde.NINGUNO),
    ('3D-PRV', Grupo.CONSULTORIO, 'Provisorio impreso', Donde.NINGUNO),
    ('3D-', Grupo.CONSULTORIO, 'Impresión 3D', Donde.NINGUNO),
]

#: Si el código no dice nada (un catálogo propio), la rama de la familia da el grupo.
_GRUPO_DE_RAMA = {'fija': Grupo.FIJOS, 'removible': Grupo.REMOVIBLE, 'implantes': Grupo.IMPLANTES}


def donde_por_datos(datos_pedidos):
    datos = set(datos_pedidos or [])
    if 'Piezas' in datos:
        return Donde.PIEZAS
    if datos & {'Pieza', 'Pieza o arcada'}:
        return Donde.PIEZA
    if 'Arcada' in datos:
        return Donde.ARCADA
    return Donde.NINGUNO


def clasificar(codigo, familia_nombre, categoria, datos_pedidos):
    """(grupo, qué es, dónde) de un ítem del catálogo."""
    for prefijo, grupo, que_es, donde in _POR_CODIGO:
        if codigo.upper().startswith(prefijo):
            return grupo, que_es, donde
    return _GRUPO_DE_RAMA.get(categoria, Grupo.CONSULTORIO), familia_nombre, donde_por_datos(datos_pedidos)
