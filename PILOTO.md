# Se Renta 2.0 · Entorno aislado
Supabase es el único backend. El legado Firebase permanece en el historial de Git (b401103) y el proyecto original se conserva intacto. No importar datos de prueba. Consultar [el procedimiento privado](cloud/README.md) antes de preparar el piloto. No repetir la inicialización remota.

## Desarrollo

Node 24, npm, Docker Linux amd64, Chromium. En la nube usa HOME=/workspace/.supahome y npm_config_cache=/workspace/.npm-cache para la CLI. Desde la raíz de la app ejecuta estos comandos en orden.

```sh
npm ci --no-audit --no-fund
bash scripts/stack.sh
node --test tests/community.mjs
docker exec -i supabase_db_se-renta-app-web psql -U postgres -d postgres -v ON_ERROR_STOP=1 < tests/roles.sql
npm run build -- --webpack
node scripts/local.mjs
```

Para desarrollo usa node scripts/local.mjs --dev en lugar del servidor compilado. No ejecutes ambos juntos. Con la landing en el puerto 3002 ejecuta node tests/mobile.mjs en otra terminal. La prueba bloquea teselas externas para no depender de OpenStreetMap. El mapa usa teselas públicas en uso interactivo y requiere revisar atribución, política de uso y capacidad antes de cualquier lanzamiento.

En Docker VFS la imagen multicapa de PostgreSQL excede la capacidad disponible. scripts/docker/prepare.sh usa el sistema de archivos oficial por digest y lo importa en una capa con la configuración de arranque original. La etiqueta local identifica una imagen reempaquetada. No subirla a ningún registro. La CLI usa el registro ghcr.io y omite servicios auxiliares. No ejecutar db reset ni stop --no-backup. Al recuperar una base existente, comparar migraciones locales antes de aplicar cambios en local.

## Identidad y permisos

El mapa local admite lectura anónima para pruebas. En el piloto se exige invitación. La demo pública usa únicamente ejemplos en memoria. Para contribuciones se requiere Google en Supabase Auth. En una configuración local privada habilitar auth.external.google y proporcionar SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID y SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET mediante entorno seguro. Registrar el callback de Auth del puerto 54321 en Google y permitir el retorno de la app en 127.0.0.1 puerto 3001, ruta /auth/callback. Solo después habilitar PILOT_GOOGLE_ENABLED=1. La app obtiene la clave publicable local sin copiar claves al repositorio. El rol admin debe estar en app_metadata controlado por servidor. No fiarse de user_metadata ni de un email para asignar permisos.

## Fase 2 · panel y controles de confianza

En una base de desarrollo existente revisa el historial antes de ejecutar `npx -y supabase@3.7.0 migration up --local`. Las migraciones 20261218 conservan los datos y bloquean el avance si encuentran premios antiguos sin testigos suficientes para reconstruir su historial. Reconciliar esos casos requiere una decisión humana. No reiniciar ni vaciar para saltar esa protección.

El panel aparece al iniciar sesión con rol admin de servidor. Usa el buscador compartido por identificador, alias o texto. Cada sección pagina en grupos de 25. Una cuenta restringida no puede reportar ni votar. Una suspensión bloquea también las operaciones de miembro. Los administradores no pueden sancionarse, asignar privilegios ni editar puntos directamente. El panel conserva motivos, versiones y referencias privadas. No escribir nombres, teléfonos, expedientes ni documentos como motivo.

- Los umbrales y puntos se fijan por versión del reporte. Los límites operativos y la presentación de insignias se aplican al guardar. Restaurar genera una nueva versión. Las opciones de pausa no incluyen alertas de fraude, apelaciones ni controles de privacidad. Los avisos son internos.
- Una confirmación aporta evidencia para reputación solo si al votar la cuenta ya tenía la antigüedad exigida. Se excluyen apoyos recíprocos y rutas inversas de dos pasos durante 90 días, apoyo repetido al mismo autor y parejas recurrentes durante 30 días. Se conserva la relación aunque se retire la señal. La ausencia de coincidencias no certifica independencia. La persona revisora debe verificar fuera del mapa la autenticidad de la evidencia. Los casos duplicados por precio y punto aproximado en 30 días pueden requerir revisión adicional.
- La aceptación captura testigos y peso. Solo los eventos vigentes cuentan para puntos, extensión futura e insignias. La revocación se registra una sola vez. Se puede retirar el reconocimiento sin ocultar la vivienda. La pérdida de testigos válidos, una sanción de un participante, una revisión negativa o el rechazo de una apelación pueden invalidar el evento. Una restitución del anuncio no vuelve a otorgar puntos. No hay transferencia de reputación a servicios.
- Las escrituras de confianza se serializan en un bloqueo transaccional para este piloto. Antes de ampliar, medir contención y revisar un diseño por componente del grafo. Los votos de riesgo no sancionan automáticamente a la persona. El sistema no verifica documentos, imágenes ni titularidad y no emplea geolocalización de dispositivos para inferir identidad.
- La búsqueda usa rectángulos aproximados y texto literal sin distinguir mayúsculas. El precio desconocido queda fuera al establecer un límite. Cada página muestra hasta 50 ubicaciones. Cambiar una ficha con señales o un caso requiere revisión en lugar de reemplazar la evidencia. La lectura pública no incluye identidades de votantes.

### Verificación reproducible

Con Node 24 y dependencias instaladas, ejecutar `bash scripts/check-pilot.sh` para lint del piloto, tipos y suites PGlite. Para la batería completa, iniciar la pila y los dos servidores descritos arriba y usar `bash scripts/check-pilot.sh --integration`. Se prueban permisos y evidencia con transacciones revertidas, 2.000 reportes sintéticos, dos escritores y un observador, interfaz pública y panel con datos simulados. Las secuencias de PostgreSQL pueden avanzar durante un rollback. Usar exclusivamente la instancia aislada. La prueba de Chromium requiere /usr/bin/chromium. No hay sesión OAuth real en las pruebas.

Los archivos .github/workflows/pilot.yml de ambos repositorios solo admiten invocación explícita o reutilización. Exigen la rama dev/supabase-pilot, permisos de lectura y un ejecutor efímero privado con etiqueta se-renta-isolated, Linux x64, Node 24, Docker sin datos previos y Chromium. No usar un ejecutor persistente con acceso a secretos o producción. El flujo de app usa APP_ONLY=1 y omite la landing del otro repositorio. En local se comprueban ambas. GitHub requiere el workflow en la rama predeterminada para habilitar el despacho manual. No fusionar el piloto para habilitar CI.

### Revisión de casos y correcciones · 19 de diciembre

La migración 20261219000100 separa cuatro decisiones. Las resoluciones de un trámite no sustituyen a las demás.

| Trámite | Quién solicita | Condiciones de resolución |
| --- | --- | --- |
| Visibilidad de vivienda | Autor de una ficha retirada o en revisión | Moderación independiente. Restituir la ficha no devuelve puntos. |
| Reconocimiento retirado | Autor, una vez por retiro | Quien revisa no puede ser autor, votante, responsable de la aprobación original ni de la revocación. Se revalidan señales actuales, testigos originales, estado del reporte y cuentas. El saldo se deriva del último evento del historial. |
| Restricción o suspensión | Titular con sesión de Google y registro de la medida | La solicitud sigue disponible bajo suspensión. Solo se admite una por medida. Una persona distinta de quien la impuso puede aceptarla. Recuperar acceso no repone puntos. |
| Corrección | Autor de un reporte vigente y con evidencia previa | Los positivos no se transfieren. Tras la aceptación se archiva la versión anterior sin borrar sus datos y se abre otra con la misma ubicación y vencimiento. Si hay alertas de riesgo, inactividad o apelación pública pendiente, debe resolverse primero. Una misma propiedad no puede acumular reconocimientos por sus correcciones. |

En el panel, abrir Solicitudes de revisión. El equipo ve hasta 100 pendientes por antigüedad. Cada persona ve hasta 50 solicitudes propias. No compartir las referencias privadas con otras personas. Las resoluciones no son reintentables una vez cerradas. Si las cuentas tienen medidas históricas sin registro de auditoría, revisar manualmente antes de abrir el piloto. La recuperación de una cuenta de Google inaccesible requiere un canal externo. Para separación completa de responsabilidades preparar al menos tres revisores distintos, además de los votantes de prueba.

### Prueba persistente de extremo a extremo

En una pila local desechable, después de las pruebas con rollback, con la app compilada y `node scripts/local.mjs` activo, ejecutar `node tests/persistence.mjs --seed-local`. Solo admite Supabase en 127.0.0.1:54321 y Postgres en 127.0.0.1:54322. APP_PORT cambia el puerto local de Next. El proceso crea cuatro cuentas sintéticas con contraseñas aleatorias, simula proveedor Google, antigüedad y roles en esas filas, e inicia sesiones reales con Auth local. Solo las cookies de usuario llegan al navegador. Cada ejecución deja una muestra nueva en la base local, incluida una cuenta de administración ficticia. No ejecutar en la nube remota ni en una base compartida.

Verifica el alta de perfil mediante alias, edición de aviso, dos confirmaciones independientes, cero puntos antes de moderar, corroboración humana, un evento de reputación en PostgreSQL y salida. Las condiciones de acceso del piloto remoto se prueban por separado mediante la suite privada. El intercambio OAuth con Google y el envío de invitaciones reales requieren la configuración de Mía.
