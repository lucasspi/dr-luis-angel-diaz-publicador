# Cambios

## 0.6.1

- Cuando OpenAI retira el modelo que usa Codex, la app prueba sola con el sustituto y, si tampoco está, con el que Codex recomienda. Antes fallaban todas las reflexiones con «Codex falló (código 1)».
- Si no hay ningún modelo disponible, el mensaje dice que hay que actualizar Codex.

## 0.6.0

- Cada reflexión nueva se publica en español, portugués e inglés, con el mismo slug, fecha e imagen.
- La lista de publicaciones muestra las versiones PT y EN; al borrar una reflexión también se eliminan ambas traducciones.
- En macOS, la instalación de una actualización se ofrece después de que el sistema termine de validarla.

## 0.5.0

- Cada reflexión nueva se publica también en portugués: Codex devuelve las dos versiones en la misma pasada y la portuguesa va a `content/posts/pt/` (el sitio la sirve en `/pt/<slug>` cuando esté actualizado).
- Selo «PT» en la lista de publicaciones; al borrar una reflexión se va también su versión en portugués.
- La fecha de publicación vuelve a ser la de hoy, siempre. Ya no se adivina la fecha del documento (eso mandaba reflexiones nuevas al fondo del índice).

## 0.4.3

- Sincronización manual de suscriptores con Resend desde Configuración.
- Procesamiento manual de avisos pendientes, con confirmación antes del envío.
- Autorización administrativa independiente de la consulta de suscriptores.

## 0.4.2

- Columna Oraciones en la tabla de temas, con conteo por tema y ordenación.

## 0.4.1

- Selector de tema destacado en el formulario de audio, con campo más grande e indicación de desplegable.

## 0.4.0

- Lista de suscriptores de solo lectura, conectada a Apps Script.
- Selección de avisos por reflexión y publicación conjunta de los lotes para un único correo.
- Formularios de reflexiones y audio con tarjetas, campos y acciones consistentes.
- Eliminación de oraciones con confirmación y retirada del audio, portada y transcripción.
- Revisión de avisos cada 12 horas mediante Apps Script.
