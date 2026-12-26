# ADR 0046: Conectar un calendario pegando solo el link

Fecha: 26 dic 2026 · Estado: propuesta (se acepta con el merge)

## Contexto
Conectar un calendario pedía nombre, tipo y link, en ese orden, y el link (lo difícil) venía al final. Las guías de iCloud y
Outlook estaban cerradas y juntas. Google Calendar no se podía conectar: el servidor rechazaba sus links.

## Decisión
1. **Se acepta Google**, con su "Dirección secreta en formato iCal". Es un .ics, igual que los otros: no cambia la base ni
   la lectura. De `calendar.google.com` solo se acepta esa dirección (`/calendar/ical/…/private-…/….ics`): la
   pública falla si el calendario no es público, y no queremos empujar a nadie a publicarlo.
2. **Solo se pide el link.** El nombre sale del propio calendario (`X-WR-CALNAME`), salvo que sea un correo (así llama Google
   al principal) o algo genérico: ahí se usa el proveedor. El tipo sale del nombre (`suggestKind`): "Exámenes" es `exam`,
   "Pruebas" es `quiz`, y todo lo demás, también "Clases y pruebas",
   queda `mixed`, que ya decide evento por evento (ADR 0012). La pantalla dice cómo quedó, y
   el tipo se puede cambiar.
3. **Primero eliges dónde está tu calendario** y ves solo esos pasos.
4. **Los links equivocados se explican** al pegarlos. El link HTML de Outlook se cambia por el ICS.
5. **El mismo link no se conecta dos veces**: antes lo evitaba en parte el nombre, que ahora se inventa solo.

## Alternativas descartadas
- **"Conectar con Google" con un toque (OAuth).** Sería lo más cómodo, pero leer eventos es un permiso sensible: sin la
  verificación de Google aparece una advertencia de app no verificada y hay un
  [tope de 100 personas](https://support.google.com/cloud/answer/7454865). Se puede retomar si la app crece.
- **Subir un archivo .ics.** Es una foto: los cambios posteriores no llegarían.
- **Contraseña de aplicación de Apple (CalDAV).** Más pasos, y da acceso a mucho más que un calendario.

## Consecuencias
- El link de Google se saca [desde un computador](https://support.google.com/calendar/answer/37648), y una universidad o
  empresa puede tenerlo desactivado.
- Google entrega el historial completo: un calendario de más de 3 MB se rechaza con un mensaje.
- Los nombres de botones de Apple, Google y Microsoft pueden cambiar; las guías están en `HowTo.tsx`.
