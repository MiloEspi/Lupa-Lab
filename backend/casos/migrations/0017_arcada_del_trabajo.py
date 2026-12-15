from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('casos', '0016_fecha_pedida'), ('catalogo', '0008_como_se_pide')]

    operations = [
        migrations.AddField(
            model_name='trabajo',
            name='arcada',
            field=models.CharField(
                blank=True,
                choices=[('', 'No aplica'), ('superior', 'Superior'), ('inferior', 'Inferior'), ('ambas', 'Las dos')],
                default='',
                max_length=10,
            ),
        ),
    ]
