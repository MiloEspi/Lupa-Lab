from django.db import migrations

# Copia de catalogo/semilla.py al día de hoy: una migración no importa código que puede cambiar.
ANTERIORES = {
    'Coronas': [
        'Arcada a trabajar',
        'Antagonista',
        'Registro de mordida',
        'Márgenes visibles',
        'Espacio oclusal',
        'Pieza, material y color',
        'Orden firmada',
    ],
    'Prótesis': ['Impresión completa', 'Registro de mordida', 'Color de encía', 'Orden firmada'],
    'Implantes': ['Scanbody correcto', 'Marca y conexión', 'Antagonista', 'Orden firmada'],
    'Incrustaciones': ['Preparación visible', 'Antagonista', 'Orden firmada'],
    'Carillas': ['Fotos con guía de color', 'Escaneo', 'Orden firmada'],
    'Placas': ['Modelo completo', 'Orden firmada'],
}

NUEVOS = {
    'Coronas': [
        'Arcada a trabajar',
        'Antagonista',
        'Registro de mordida alineado',
        'Márgenes visibles y nítidos',
        'Escaneo sin huecos cerca del margen',
        'Piezas vecinas escaneadas',
        'Espacio oclusal para el material',
        'Eje de inserción sin retenciones',
        'Color del muñón',
        'Pieza, material y color',
        'Orden firmada',
    ],
    'Pernos': [
        'Conducto completo en la impresión o el patrón',
        'Remanente coronario visible',
        'Antagonista',
        'Pieza y tipo de perno',
        'Orden firmada',
    ],
    'Prótesis': [
        'Impresión completa, con bordes',
        'Registro de mordida en relación céntrica',
        'Dimensión vertical',
        'Línea media, de sonrisa y de caninos',
        'Molde y color de dientes',
        'Color de encía',
        'Diseño del esquelético: apoyos y retenedores (si es parcial)',
        'Orden firmada',
    ],
    'Rodetes': [
        'Impresión completa, con bordes',
        'Modelo antagonista',
        'Arcada y tipo de base',
        'Orden firmada',
    ],
    'Implantes': [
        'Scanbody asentado (confirmado con radiografía)',
        'Scanbody del sistema del implante',
        'Número de referencia del scanbody',
        'Marca, diámetro y conexión',
        'Encía y perfil de emergencia escaneados',
        'Antagonista',
        'Registro de mordida alineado',
        'Atornillada o cementada',
        'Orden firmada',
    ],
    'Híbridas': [
        'Números de referencia de los scanbodies',
        'Marca y conexión de los implantes',
        'Llave de verificación',
        'Encía escaneada',
        'Registro de mordida y dimensión vertical',
        'Fotos de cara y sonrisa',
        'Prototipo aprobado',
        'Orden firmada',
    ],
    'Incrustaciones': [
        'Preparación visible',
        'Márgenes nítidos',
        'Cavidad sin retenciones',
        'Espacio oclusal para el material',
        'Antagonista',
        'Registro de mordida alineado',
        'Pieza, caras, material y color',
        'Orden firmada',
    ],
    'Carillas': [
        'Escaneo de la preparación',
        'Reducción suficiente',
        'Márgenes visibles',
        'Fotos de la sonrisa con la guía de color',
        'Color del muñón',
        'Posición del borde incisal',
        'Encerado o mock-up aprobado',
        'Antagonista y mordida',
        'Orden firmada',
    ],
    'Placas': ['Las dos arcadas', 'Registro de mordida', 'Tipo y espesor', 'Orden firmada'],
}

#: Familias que caían en "Genérico" (solo la orden firmada) y ahora tienen su checklist.
FAMILIAS = {
    'Prótesis fija': 'Pernos',
    'Prótesis híbrida': 'Híbridas',
    'Rodete de registro': 'Rodetes',
    'Estructuras en titanio': 'Implantes',
}


def ampliar_checklists(apps, schema_editor):
    """Solo se reemplaza lo que sigue igual a la semilla: si el laboratorio ya editó un
    checklist o le cambió el checklist a un trabajo, esa decisión manda."""
    PlantillaChecklist = apps.get_model('catalogo', 'PlantillaChecklist')
    ItemCatalogo = apps.get_model('catalogo', 'ItemCatalogo')
    Familia = apps.get_model('catalogo', 'Familia')
    for laboratorio_id in Familia.objects.values_list('laboratorio_id', flat=True).distinct():
        listas = {c.nombre: c for c in PlantillaChecklist.objects.filter(laboratorio_id=laboratorio_id)}
        for nombre, items in ANTERIORES.items():
            lista = listas.get(nombre)
            if lista and list(lista.items) == items:
                lista.items = NUEVOS[nombre]
                lista.save(update_fields=['items'])
        generico = listas.get('Genérico')
        if not generico:
            continue
        for familia, nombre in FAMILIAS.items():
            trabajos = ItemCatalogo.objects.filter(
                laboratorio_id=laboratorio_id, familia__nombre=familia, plantilla_checklist=generico
            )
            if not trabajos.exists():
                continue
            if nombre not in listas:
                listas[nombre] = PlantillaChecklist.objects.create(
                    laboratorio_id=laboratorio_id, nombre=nombre, items=NUEVOS[nombre]
                )
            trabajos.update(plantilla_checklist=listas[nombre])


class Migration(migrations.Migration):
    dependencies = [
        ('catalogo', '0003_despacho_y_plazos'),
    ]

    operations = [
        migrations.RunPython(ampliar_checklists, migrations.RunPython.noop),
    ]
