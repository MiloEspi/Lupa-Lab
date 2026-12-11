import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('casos', '0010_pizarron_y_pantalla'),
        ('cuentas', '0004_pizarron_y_pantalla'),
    ]

    operations = [
        migrations.AddField(
            model_name='caso',
            name='urgente',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='caso',
            name='urgente_desde',
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='caso',
            name='urgente_por',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name='+',
                to='cuentas.membresia',
            ),
        ),
        migrations.AddField(
            model_name='caso',
            name='urgente_motivo',
            field=models.CharField(blank=True, max_length=200),
        ),
        migrations.AddField(
            model_name='caso',
            name='urgente_con_recargo',
            field=models.BooleanField(default=False),
        ),
    ]
