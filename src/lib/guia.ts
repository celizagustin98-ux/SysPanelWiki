/**
 * Centro de ayuda / Guía del sistema: el mismo contenido se ve en /ayuda (todos), en
 * Configuración → Guía del sistema (administradores) y se exporta como PDF.
 * Para agregar un tema, sumá una entrada a GUIA. `ruta` ata el tema a una pantalla:
 * el botón «?» del encabezado de esa pantalla abre este tema.
 */

export type SeccionGuia = {
  id: string;
  titulo: string;
  icono: string; // nombre del ícono de lucide (ver CentroAyuda.tsx)
  resumen: string;
  /** Pantalla a la que corresponde (prefijo de la dirección). */
  ruta?: string;
  /** Solo lo ven los administradores. */
  soloAdmin?: boolean;
  pasos?: { titulo: string; detalle: string }[];
  consejos?: string[];
};

export const GUIA: SeccionGuia[] = [
  {
    id: "inicio",
    titulo: "Primeros pasos",
    icono: "Rocket",
    resumen:
      "El sistema reúne en un solo lugar el trabajo del área: tickets, equipos, tóners, guardias, instructivos, oficina y credenciales. Cada persona entra con su usuario y ve solo los módulos que su rol permite.",
    pasos: [
      {
        titulo: "Ingresar",
        detalle:
          "Entrá con tu usuario o correo y tu contraseña. El ojito del campo muestra lo que escribiste. Al entrar aparece una bienvenida con tu nombre.",
      },
      {
        titulo: "Moverse por el sistema",
        detalle:
          "El menú de la izquierda lleva a cada módulo. Con Ctrl + B (o el botón redondo del borde) se contrae y quedan solo los íconos. En el celular, los módulos están en la fila de botones debajo del encabezado.",
      },
      {
        titulo: "Ayuda en cada pantalla",
        detalle:
          "El signo «?» al lado del título de cada módulo abre la ayuda de esa pantalla. Todos los temas están en Mi cuenta → Centro de ayuda.",
      },
      {
        titulo: "Escanear un equipo",
        detalle:
          "El ícono de escaneo de la barra superior abre la cámara para leer la etiqueta QR de un equipo.",
      },
      {
        titulo: "Notificaciones",
        detalle:
          "La campana muestra avisos: tickets asignados, fallas reportadas por QR, stock crítico y vencimientos.",
      },
      {
        titulo: "Mi cuenta",
        detalle:
          "Tocá tu foto (al pie del menú, o arriba a la derecha en el celular): ahí están Mi perfil, Configuración, el Centro de ayuda, Accesibilidad y Cerrar sesión. El modo claro u oscuro se cambia con el sol o la luna de arriba.",
      },
    ],
    consejos: [
      "Cerrá sesión al usar una computadora compartida.",
      "Al pasar el mouse por un módulo del menú, el sistema ya empieza a cargarlo: se abre casi al instante.",
    ],
  },
  {
    id: "cuenta",
    titulo: "Mi perfil, accesibilidad y avisos",
    icono: "UserRound",
    ruta: "/perfil",
    resumen:
      "Tus datos personales, tu foto, tu contraseña, los avisos por Telegram y cómo querés ver el sistema.",
    pasos: [
      {
        titulo: "Datos y foto",
        detalle:
          "En Mi perfil cargás nombre, puesto, teléfono, interno y una frase sobre vos. La foto se puede encuadrar y hacer zoom antes de guardarla.",
      },
      {
        titulo: "Cambiar la contraseña",
        detalle: "Escribí la nueva dos veces. Se recomienda una frase larga, fácil de recordar.",
      },
      {
        titulo: "Avisos personales por Telegram",
        detalle:
          "En Mi perfil → Telegram generás un código y se lo mandás al bot por privado con /vincular CÓDIGO. Desde ese momento te llegan tus avisos (tickets asignados, vencidos) a tu Telegram.",
      },
      {
        titulo: "Accesibilidad",
        detalle:
          "Mi cuenta → Accesibilidad: Texto más grande, Alto contraste (textos y bordes más marcados) y Sin animaciones. Se recuerda en cada computadora.",
      },
      {
        titulo: "Modo claro u oscuro",
        detalle: "Mi cuenta → Modo claro / Modo oscuro. Se recuerda en cada computadora.",
      },
    ],
  },
  {
    id: "dashboard",
    titulo: "Dashboard",
    icono: "LayoutDashboard",
    ruta: "/dashboard",
    resumen: "Es la pantalla de inicio: resume lo más importante del día en un vistazo.",
    pasos: [
      {
        titulo: "Mi día",
        detalle: "Arriba ves lo que tenés asignado, lo que vence hoy y la guardia del día.",
      },
      {
        titulo: "Leer los indicadores",
        detalle:
          "Tickets abiertos, tóners en stock crítico, controles vencidos y otras alertas del área. Todos ven la misma información.",
      },
      {
        titulo: "Ir al detalle",
        detalle: "Cada tarjeta lleva al módulo correspondiente para actuar.",
      },
    ],
  },
  {
    id: "tickets",
    titulo: "Tickets (mesa de ayuda)",
    icono: "Ticket",
    ruta: "/tareas",
    resumen:
      "Registra cada pedido o problema y lo acompaña hasta que se termina. Todo queda en la actividad del ticket: quién lo tomó, qué se hizo y cuándo se cerró.",
    pasos: [
      {
        titulo: "Ver mis tickets",
        detalle:
          "Elegí Todos, Mis tickets (los que tenés asignados) o Cargados por mí. Las tarjetas de arriba filtran por estado. El sistema recuerda tu elección.",
      },
      {
        titulo: "Colores de cada estado",
        detalle:
          "Pendiente rojo, Asignado violeta, Trabajando celeste, En espera ámbar, Resuelto verde y Terminado gris.",
      },
      {
        titulo: "Crear un ticket",
        detalle:
          "Botón 'Nuevo ticket'. Completá título, descripción, prioridad, sector y, si corresponde, el equipo afectado (podés buscarlo o escanear su QR). Podés partir de una plantilla.",
      },
      {
        titulo: "Checklist de tareas",
        detalle:
          "Un ticket puede tener una lista de pasos para tildar (al crearlo, desde una plantilla o desde un ticket recurrente). La lista muestra el avance ☑ 3/5.",
      },
      {
        titulo: "Avanzar el ticket",
        detalle:
          "El botón grande muestra siempre el siguiente paso: 'Tomar ticket' → 'Empezar a trabajar' → 'Marcar resuelto' → 'Terminar ticket'. El cambio se ve al instante.",
      },
      {
        titulo: "Poner en espera",
        detalle:
          "Si dependés de otra persona o de un repuesto, usá 'Poner en espera' y después 'Retomar'.",
      },
      {
        titulo: "Resolver",
        detalle:
          "Al marcarlo resuelto se pide qué se hizo. Esa nota queda visible para todos. Las respuestas guardadas ahorran escribir lo mismo.",
      },
      {
        titulo: "Comentarios, adjuntos e instructivos",
        detalle:
          "Dentro del ticket podés comentar, adjuntar archivos y vincular el instructivo que usaste o el equipo.",
      },
      {
        titulo: "Tickets recurrentes",
        detalle:
          "Para tareas que se repiten (controles, backups, revisiones): se crean solos según la frecuencia elegida, con su checklist.",
      },
      {
        titulo: "Historial",
        detalle:
          "La pestaña Historial muestra los tickets terminados mes a mes, con tiempos y rankings. Desde ahí se puede reabrir un ticket.",
      },
    ],
    consejos: [
      "Cada cambio de estado queda registrado automáticamente en la actividad.",
      "Las fallas reportadas escaneando un QR llegan como tickets con la etiqueta 'Reportado por QR'.",
      "Desde Telegram se puede crear un ticket con /ticket y tomarlo o resolverlo con los botones del aviso.",
    ],
  },
  {
    id: "solicitudes",
    titulo: "Solicitudes por QR",
    icono: "Inbox",
    resumen:
      "Cada lugar (consultorio, sector) tiene un cartel con un QR. Quien lo escanea con el celular le pide una tarea a Sistemas sin tener usuario. Las solicitudes llegan a Tickets → Solicitudes, separadas de los tickets internos.",
    pasos: [
      {
        titulo: "Crear los lugares",
        detalle:
          "Tickets → Solicitudes → Lugares y QR: escribí el lugar, el sector y la planta y tocá Agregar.",
      },
      {
        titulo: "Imprimir los carteles",
        detalle:
          "En la misma ventana: Cartel (uno), Un cartel por hoja o 4 por hoja (para escritorios). Pegalos donde se vean.",
      },
      {
        titulo: "Qué completa quien pide",
        detalle:
          "Qué necesita, su nombre, su interno (opcional) y si es urgente. Recibe un número y un código de seguimiento.",
      },
      {
        titulo: "Aceptar",
        detalle:
          "Crea el ticket con los datos de quien pidió (las urgentes salen con prioridad Alta). Podés elegir categoría y a quién asignarlo.",
      },
      {
        titulo: "Rechazar",
        detalle: "Con un motivo (hay motivos rápidos). Quien pidió lo ve al consultar su código.",
      },
      {
        titulo: "Seguimiento",
        detalle:
          "Volviendo a escanear el QR (o con su código), quien pidió ve si está recibida, en curso, resuelta o rechazada.",
      },
      {
        titulo: "Avisos",
        detalle:
          "Cada solicitud llega a la campana de quienes atienden tickets y, si está encendido en Bot Sistema, al grupo de Telegram (en el horario de envío).",
      },
    ],
    consejos: [
      "Los QR funcionan dentro de la red del lugar (el wifi interno).",
      "Si un QR ya no se usa, desactivalo: deja de aceptar pedidos sin perder el historial.",
    ],
  },
  {
    id: "activos",
    titulo: "Activos IT (inventario)",
    icono: "Boxes",
    ruta: "/inventario",
    resumen:
      "La planilla técnica de cada equipo: PCs, notebooks, impresoras, monitores, switches, teléfonos, tablets y celulares. Incluye ubicación, asignación, reparaciones, controles, adjuntos y su etiqueta QR.",
    pasos: [
      {
        titulo: "Dar de alta un equipo",
        detalle:
          "'Nuevo activo': elegí la categoría y completá los datos. Los campos técnicos cambian según la categoría (por ejemplo IP y MAC para equipos de red).",
      },
      {
        titulo: "Ubicación física",
        detalle:
          "Además de planta y sector, cargá el puesto, escritorio o rack. Se ve en la planilla, la tabla y la etiqueta.",
      },
      {
        titulo: "Buscar y filtrar",
        detalle:
          "Buscá por código, descripción, IP, serie o ubicación. Usá los filtros por estado, sector y 'Filtros' para planta, modelo o controles vencidos. Con 'Columnas' elegís qué columnas ver.",
      },
      {
        titulo: "Planilla técnica",
        detalle:
          "Clic en un equipo: pestañas de Resumen, Historial, Tickets, Reparaciones, Asignaciones y Archivos.",
      },
      {
        titulo: "Registrar control, reparación o asignación",
        detalle: "Desde la planilla o desde los botones de cada fila.",
      },
      {
        titulo: "Tóner de una impresora",
        detalle:
          "En la planilla de una impresora, 'Registrar cambio de tóner' descuenta del depósito y queda en Tóners → Cambios de tóner.",
      },
      {
        titulo: "Importar y exportar",
        detalle:
          "'Importar' acepta Excel o CSV con las columnas del módulo. 'Más' exporta a Excel, CSV o JSON.",
      },
      {
        titulo: "Ciclo de vida y costos",
        detalle:
          "En la planilla de cada equipo: vida útil (2 a 10 años), fin de vida útil, valor actual estimado (amortización lineal), lo gastado en reparaciones y el costo total. Si las reparaciones superan la mitad de lo que costó, lo avisa.",
      },
      {
        titulo: "Dar de baja",
        detalle:
          "Desde Ciclo de vida: fecha y motivo. Sale del inventario activo pero conserva su historial, y se quita su plan de mantenimiento.",
      },
      {
        titulo: "Mantenimiento preventivo automático",
        detalle:
          "Con el plan cargado (cada N meses), 3 días antes de la fecha se crea solo el ticket de mantenimiento y avisa a quienes atienden tickets. Al resolverlo, la próxima fecha se corre sola.",
      },
    ],
  },
  {
    id: "qr",
    titulo: "Etiquetas y escaneo QR",
    icono: "QrCode",
    resumen:
      "Cada equipo lleva una etiqueta con un QR. Quien la escanea con el celular abre la ficha del equipo: el personal de Sistemas ve acciones rápidas y cualquier otra persona puede reportar una falla sin tener cuenta.",
    pasos: [
      {
        titulo: "Imprimir etiquetas",
        detalle:
          "Activos IT → 'Etiquetas'. Elegí qué imprimir (sin etiqueta, para reimprimir, seleccionados o filtrados) y el formato: rollo estándar, rollo mini o A4. Revisá la vista previa e imprimí.",
      },
      {
        titulo: "Confirmar las impresas",
        detalle:
          "Después de imprimir, el sistema pregunta si salieron bien: así dejan de figurar como pendientes.",
      },
      {
        titulo: "Impresora térmica de 57 mm",
        detalle:
          "En la configuración de la impresora: papel de 57 mm de ancho, márgenes en 0 y escala 100 %.",
      },
      {
        titulo: "Escanear con sesión",
        detalle:
          "Aparecen botones grandes: planilla técnica, abrir ticket, registrar control, cambiar ubicación, asignar, reparación y reimprimir etiqueta.",
      },
      {
        titulo: "Clave o PIN",
        detalle:
          "Según la configuración, al escanear se pide la contraseña o un PIN de 4 a 6 números (se crea la primera vez). Por defecto, una vez cada 8 horas por dispositivo.",
      },
      {
        titulo: "Reporte de fallas sin cuenta",
        detalle:
          "Quien no tiene usuario ve el equipo y un formulario: '¿Qué le pasa?', nombre e interno. Se crea un ticket vinculado y se avisa a Sistemas.",
      },
      {
        titulo: "Etiquetas en blanco",
        detalle:
          "En 'Etiquetas' → 'Etiquetas en blanco' se reservan códigos nuevos. Pegás la etiqueta en el equipo, la escaneás y se abre el alta con ese código.",
      },
    ],
    consejos: [
      "La cámara del celular necesita HTTPS (ver Configuración → General → Dirección impresa en el QR).",
      "Con un lector de códigos USB también se puede: el buscador y la auditoría aceptan el código leído.",
    ],
  },
  {
    id: "auditoria-fisica",
    titulo: "Auditoría física de activos",
    icono: "ClipboardList",
    ruta: "/inventario-auditoria",
    resumen:
      "Recorrer un sector escaneando etiquetas para comprobar qué equipos están, cuáles faltan y cuáles aparecieron en otro lugar.",
    pasos: [
      {
        titulo: "Crear la auditoría",
        detalle:
          "Activos IT → 'Auditoría' → 'Nueva auditoría'. Elegí planta y sector: el sistema calcula cuántos equipos se esperan.",
      },
      {
        titulo: "Escanear",
        detalle:
          "Activá la cámara (lee una etiqueta tras otra) o usá un lector USB. Opcional: escribí la 'Ubicación actual' (por ejemplo Box 3) y se guarda en cada equipo escaneado.",
      },
      {
        titulo: "Leer el resultado",
        detalle:
          "Cada lectura se clasifica: Encontrado, Figura en otro lugar (con botón 'Mover acá'), Código sin equipo (con 'Dar de alta') o Ya escaneado.",
      },
      {
        titulo: "Cerrar e informar",
        detalle:
          "'Cerrar auditoría' genera el informe PDF con faltantes, encontrados en otro lugar, códigos sin registrar y firmas.",
      },
    ],
  },
  {
    id: "toners",
    titulo: "Tóners",
    icono: "Printer",
    ruta: "/toners",
    resumen:
      "Depósito de tóners con stock en tiempo real, registro de cada cambio en las impresoras, pedidos al proveedor con seguimiento, etiquetas por unidad y estadísticas de consumo.",
    pasos: [
      {
        titulo: "Depósito",
        detalle:
          "Stock de cada modelo con su mínimo. El cartel de críticos muestra lo que hay que pedir. 'Ingresar stock' suma lo que llega (y puede generar las etiquetas en el momento); 'Sacar del depósito' es para salidas que no son un cambio en una impresora (otra sede, falla, préstamo, ajuste), con su motivo.",
      },
      {
        titulo: "Registrar un cambio de tóner",
        detalle:
          "Cambios de tóner → elegí primero el modelo que ponés (muestra cuántos hay), después el código del que entra (sugiere los del depósito) y el del que se retira. El que entra se descuenta solo y el que sale queda descartado. Se carga fecha, quién lo cambió, sector e impresora (opcional).",
      },
      {
        titulo: "Sin etiqueta o sin código",
        detalle:
          "Si el tóner que ponés no tiene etiqueta, tildá 'No tiene etiqueta': se descuenta por el modelo. Si el que sacás es de antes del sistema, tildá 'No tiene código'.",
      },
      {
        titulo: "Vida de un código",
        detalle:
          "En Cambios de tóner buscá un código para ver cuándo se generó, dónde se instaló, cuándo se retiró y cuánto duró.",
      },
      {
        titulo: "Pedidos",
        detalle:
          "Armá el pedido al proveedor (sugiere los modelos en stock crítico) y seguilo: borrador, enviado, confirmado, recibido en parte o completo. Cada recepción suma al stock y guarda el número de remito; todo queda en el historial del pedido.",
      },
      {
        titulo: "Códigos",
        detalle:
          "'Generar códigos': elegí el modelo y la cantidad; muestra el rango que se va a crear e imprime las etiquetas en rollo o A4. La solapa muestra los lotes de cada mes y en qué estado está cada unidad.",
      },
      {
        titulo: "Consumo y estadísticas",
        detalle:
          "Cuántos cambios hubo, cuánto dura un tóner en promedio, qué sector y qué impresora consumen más, la tabla por sector (cada cuánto se cambia y el próximo cambio estimado) y cuánto alcanza el stock de cada modelo.",
      },
    ],
    consejos: [
      "Para que las estadísticas sean precisas, registrá cada cambio en 'Cambios de tóner' (o desde la planilla de la impresora).",
      "Las duraciones y el próximo cambio estimado aparecen cuando un lugar tiene al menos dos cambios registrados.",
    ],
  },
  {
    id: "guardias",
    titulo: "Guardias / Horarios",
    icono: "CalendarClock",
    ruta: "/guardias",
    resumen:
      "Calendario de guardias del área, horario semanal de cada empleado, horas extras y la liquidación del período 21 → 20.",
    pasos: [
      { titulo: "Cargar guardias", detalle: "Elegí el operario y los días en el calendario." },
      {
        titulo: "Vacaciones",
        detalle: "Se registran por operario y se ven en el resumen del período.",
      },
      {
        titulo: "Horario semanal",
        detalle:
          "En 'Horarios y horas extras', el lápiz de cada empleado carga el desde – hasta de cada día (admite horario cortado) y suma el total de la semana.",
      },
      {
        titulo: "Horas extras",
        detalle:
          "'Cargar horas extras': empleado, fecha, desde – hasta y motivo. Las horas se calculan solas y suman al total del período.",
      },
      {
        titulo: "Liquidación",
        detalle:
          "Guardias normales y feriadas más las horas extras de cada empleado. 'Exportar PDF' genera un solo documento con todo.",
      },
      {
        titulo: "Pedir un intercambio",
        detalle:
          "Desde la celda de la planilla: quién cubre esa noche y, si quiere, qué noche devuelve. Le llega el aviso a quien cubre y a los administradores, que lo aprueban o rechazan; quien lo pidió recibe el resultado.",
      },
      {
        titulo: "Horas trabajadas",
        detalle:
          "En Horarios y horas extras, la tabla Horas trabajadas suma por empleado su horario (sin feriados ni vacaciones), las horas de guardia y las extras del período. Botón Excel para exportar.",
      },
      {
        titulo: "Avisos personales",
        detalle:
          "En Cargar empleado, vinculá cada empleado con su usuario (si no, se busca por el nombre). Con Telegram vinculado le llega por privado «mañana estás de guardia» y «esta noche estás de guardia» (evento Aviso personal de guardia en Bot Sistema).",
      },
    ],
    consejos: [
      "Los feriados se administran en Configuración → Feriados y la liquidación los toma automáticamente.",
    ],
  },
  {
    id: "instructivos",
    titulo: "Instructivos",
    icono: "BookOpen",
    ruta: "/instructivos",
    resumen: "La wiki del área: procedimientos organizados en carpetas, con texto y PDFs adjuntos.",
    pasos: [
      {
        titulo: "Carpetas",
        detalle:
          "Creá carpetas por tema (Redes, Impresoras, Altas de usuarios…). Se ordenan alfabéticamente.",
      },
      {
        titulo: "Cargar instructivos",
        detalle:
          "Entrá a la carpeta y tocá 'Cargar instructivo' (o arrastrá los PDF adentro). El botón aparece solo dentro de una carpeta.",
      },
      { titulo: "Buscar", detalle: "El buscador encuentra por título, contenido y etiquetas." },
      {
        titulo: "Fecha de revisión",
        detalle:
          "Cada instructivo puede tener una fecha para revisarlo; al llegar, aparece en los avisos para confirmar que sigue vigente.",
      },
      {
        titulo: "Vincular a tickets",
        detalle: "Desde un ticket podés vincular el instructivo que usaste para resolverlo.",
      },
    ],
  },
  {
    id: "oficina",
    titulo: "Oficina",
    icono: "BriefcaseBusiness",
    ruta: "/oficina",
    resumen:
      "Teléfonos internos, pedidos de compra con seguimiento por ítem, la agenda de proveedores y correos de la empresa, y el historial de actualizaciones de los sistemas.",
    pasos: [
      {
        titulo: "Teléfonos internos",
        detalle:
          "Buscá por nombre, sector o número. Clic en el interno lo copia. Los favoritos (estrella) quedan arriba. Se exporta a Excel.",
      },
      {
        titulo: "Personas del área",
        detalle:
          "Debajo del buscador: las personas con su puesto, interno, teléfono y correo (lo que cargó cada una en Mi perfil). Se buscan con el mismo buscador.",
      },
      {
        titulo: "Guía de internos para imprimir",
        detalle:
          "'Imprimir guía' arma una hoja A4 con todos los internos agrupados por sector, para pegar en la oficina.",
      },
      {
        titulo: "Armar un pedido",
        detalle:
          "Completá qué hace falta, la cantidad, el sector y el precio estimado; 'Marcar urgente' lo destaca. 'Generar pedido' lo numera y abre el PDF.",
      },
      {
        titulo: "Seguimiento de pedidos",
        detalle:
          "Aprobar o rechazar, marcar cada ítem comprado o recibido (también cantidades parciales), cargar proveedor y precio real y dejar notas. El estado avanza solo y todo queda en el historial.",
      },
      {
        titulo: "Pendientes de compra",
        detalle:
          "Junta lo que falta comprar o recibir de todos los pedidos, con los urgentes primero.",
      },
      {
        titulo: "Agenda · Proveedores",
        detalle:
          "Rubro, contacto, email, teléfono, WhatsApp, web, dirección y CUIT. Tocá un email o teléfono para escribir o llamar.",
      },
      {
        titulo: "Agenda · Emails de la empresa",
        detalle:
          "La casilla de cada área con su usuario y clave (cifrada). Cada cambio queda en el historial y se puede restaurar.",
      },
      {
        titulo: "Actualizaciones de sistemas",
        detalle:
          "Registro de cada versión instalada de los sistemas del lugar: qué cambió, quién la subió y cuándo.",
      },
    ],
  },
  {
    id: "credenciales",
    titulo: "Credenciales",
    icono: "KeyRound",
    ruta: "/credenciales",
    resumen:
      "Bóveda cifrada de accesos a servidores, equipos y servicios. Cada vez que alguien ve o copia una clave queda registrado.",
    pasos: [
      {
        titulo: "Guardar una credencial",
        detalle:
          "'Nueva credencial': servicio, categoría, usuario, secreto, IP o URL y notas. El secreto se guarda cifrado.",
      },
      {
        titulo: "Ver o copiar",
        detalle:
          "Las claves se muestran como ••••. El ojito las muestra u oculta y el botón de copiar las pasa al portapapeles. Cada vez que alguien ve o copia una queda en Auditoría.",
      },
      {
        titulo: "Filtrar",
        detalle:
          "Por categoría o con el buscador; las columnas se ordenan con un clic en el título.",
      },
      {
        titulo: "Vencimiento y cambio",
        detalle:
          "Al editar: 'Cambiar la clave' (cada 3, 6 o 12 meses) y 'Vence el' para cuentas, certificados o licencias que caducan. Avisa 15 días antes; el filtro 'vencida o por vencer' las junta.",
      },
      {
        titulo: "Historial",
        detalle:
          "El reloj de cada fila muestra quién la vio, copió o cambió y cuándo. En 'Claves anteriores' quedan las que se reemplazaron (cifradas): se pueden ver o restaurar.",
      },
      {
        titulo: "Compartir por un tiempo",
        detalle:
          "En el reloj → Compartida: elegí la persona y por cuánto tiempo (1 hora, una jornada, 1 día, 1 semana, 1 mes o sin vencimiento). La ve aunque su rol no esté en 'Quién la ve' y deja de verla sola al vencer; se puede quitar antes.",
      },
    ],
  },
  {
    id: "bot",
    titulo: "Bot Sistema (Telegram)",
    icono: "Send",
    resumen:
      "Avisos automáticos del sistema en el grupo de Telegram del área y por privado a cada persona, con botones para actuar sin abrir el sistema.",
    pasos: [
      {
        titulo: "Qué avisa",
        detalle:
          "Tickets críticos, vencidos o fuera de plazo, guardia del día, stock bajo de tóners, pedidos demorados, garantías, mantenimientos, respaldos que fallan, poco disco y más. Cada aviso se puede prender o apagar en Configuración → Bot Sistema.",
      },
      {
        titulo: "Horario",
        detalle:
          "Lo automático se manda solo entre las 9 y las 22 h. Lo que pasa fuera de ese horario queda en cola y sale a las 9.",
      },
      {
        titulo: "Botones",
        detalle:
          "Los avisos de tickets traen 'Lo tomo' y 'Resuelto'. Para usarlos tenés que tener tu Telegram vinculado (Mi perfil → Telegram).",
      },
      {
        titulo: "Comandos",
        detalle: "En el grupo: /ticket para crear uno y /ayuda para ver todos los comandos.",
      },
      { titulo: "Resúmenes", detalle: "Resumen diario y semanal del área, si están activados." },
    ],
  },
  {
    id: "app",
    titulo: "Usarlo como app en el celular o la PC",
    icono: "Smartphone",
    resumen:
      "El sistema se puede instalar como una app más (ícono propio, pantalla completa), sin tiendas de aplicaciones.",
    pasos: [
      {
        titulo: "En la PC (Chrome o Edge)",
        detalle:
          "Mi cuenta → 'Instalar como app'. Si no aparece, usá el ícono de instalar de la barra de direcciones.",
      },
      {
        titulo: "En Android (Chrome)",
        detalle: "Menú ⋮ → 'Instalar app' o 'Agregar a la pantalla principal'.",
      },
      { titulo: "En iPhone (Safari)", detalle: "Botón Compartir → 'Agregar a inicio'." },
      {
        titulo: "Si no aparece la opción",
        detalle:
          "El navegador solo permite instalar cuando el sistema se abre por HTTPS. Pedile al administrador que active HTTPS (ver Instalación y actualización).",
      },
    ],
  },
  {
    id: "respaldos",
    titulo: "Respaldos y clave de cifrado",
    icono: "DatabaseBackup",
    soloAdmin: true,
    resumen:
      "Configuración → Salud y respaldos: copias automáticas de toda la información, cómo restaurarlas y la clave que protege las contraseñas guardadas.",
    pasos: [
      {
        titulo: "Leer el estado",
        detalle:
          "Arriba dice si los datos están protegidos. Si algo falla, explica qué pasa y cómo arreglarlo (por ejemplo, el comando exacto si falta una herramienta en el servidor).",
      },
      {
        titulo: "Configurar",
        detalle:
          "Encendé el respaldo automático, elegí la hora (de noche), cuántos guardar, si incluye los archivos adjuntos y una carpeta en otro disco o en la red (botón 'Probar' para comprobarla).",
      },
      {
        titulo: "Hacer uno ahora",
        detalle:
          "'Hacer respaldo ahora' copia la base y los adjuntos y verifica que el archivo se pueda leer.",
      },
      {
        titulo: "Restaurar",
        detalle:
          "'Restaurar un respaldo' te guía en 4 pasos: elegir, ver qué va a pasar, confirmar escribiendo RESTAURAR y tu contraseña, y esperar. Antes guarda automáticamente el estado actual ('Antes de restaurar'), y si algo falla no cambia nada.",
      },
      {
        titulo: "Traer un respaldo de otro servidor",
        detalle:
          "'Subir un respaldo' acepta el archivo .sql.gz; se verifica antes de aceptarlo y después se restaura como cualquier otro.",
      },
      {
        titulo: "Clave de cifrado",
        detalle:
          "Protege las contraseñas de Credenciales y de la agenda. Los respaldos no la incluyen a propósito. Descargá la copia (pide tu contraseña), guardala fuera del servidor (pendrive o gestor de contraseñas, no junto a los respaldos) y confirmá que la guardaste.",
      },
    ],
    consejos: [
      "Probá una restauración en el servidor de prueba de vez en cuando: un respaldo que nunca se probó no es un respaldo.",
      "Si cambiás de servidor, llevá el respaldo y la clave de cifrado.",
    ],
  },
  {
    id: "auditoria",
    titulo: "Auditoría (registro de cambios)",
    icono: "History",
    soloAdmin: true,
    resumen:
      "Registro de quién hizo qué y cuándo en todo el sistema. Está en Configuración → Auditoría.",
    pasos: [
      { titulo: "Filtrar", detalle: "Por usuario, módulo, acción y rango de fechas." },
      { titulo: "Exportar", detalle: "Descargá el resultado en Excel para un control externo." },
    ],
  },
  {
    id: "configuracion",
    titulo: "Configuración",
    icono: "Settings2",
    ruta: "/configuracion",
    soloAdmin: true,
    resumen: "Administración del sistema (solo administradores).",
    pasos: [
      {
        titulo: "Navegación",
        detalle:
          "Las secciones están en la columna de la izquierda, agrupadas en Sistema, Accesos e Información. Cada sección tiene su propia dirección, así que se puede guardar en favoritos.",
      },
      {
        titulo: "General",
        detalle:
          "Versión instalada, accesos rápidos (usuarios activos, roles, quienes nunca ingresaron) y ajustes del QR.",
      },
      {
        titulo: "Salud y respaldos",
        detalle:
          "Disco, base de datos, respaldos automáticos, restauración, clave de cifrado y sesiones abiertas (ver Respaldos y clave de cifrado).",
      },
      { titulo: "Bot Sistema", detalle: "Token del bot, grupo del área y qué avisos se mandan." },
      {
        titulo: "Usuarios",
        detalle:
          "Tabla con rol, estado y último acceso. Tocá una fila para editar datos, cambiar rol o contraseña (con generador), cerrar sesiones, suspender o ver su actividad. Seleccionando varios podés cambiarles el rol o suspenderlos juntos.",
      },
      {
        titulo: "Suspender en vez de borrar",
        detalle:
          "Una cuenta suspendida no puede ingresar y se le cierran las sesiones, pero conserva todo su historial; se reactiva cuando quieras. Siempre queda al menos un administrador activo.",
      },
      {
        titulo: "Roles y permisos",
        detalle:
          "Creá, editá o duplicá roles y marcá qué pueden ver, crear, editar o eliminar en cada módulo. 'Comparar roles' muestra todos contra todos. El servidor aplica estos permisos.",
      },
      {
        titulo: "Feriados",
        detalle: "Feriados nacionales y propios que usa la liquidación de guardias.",
      },
      { titulo: "Reportes", detalle: "Reporte mensual del área en PDF. Arriba, el Informe mensual automático: el día 1 manda el resumen del mes anterior por Telegram (con el informe adjunto) y por mail (configurás el servidor SMTP y los destinatarios, con mail de prueba). También se puede ver y mandar a mano." },
      {
        titulo: "Datos",
        detalle:
          "Tamaño de la base y depuración de información vieja (auditoría antigua, notificaciones leídas, versiones viejas, sesiones vencidas).",
      },
    ],
  },
  {
    id: "servidor",
    titulo: "Instalación y actualización",
    icono: "Server",
    soloAdmin: true,
    resumen: "Cómo mantener el sistema al día en el servidor.",
    pasos: [
      {
        titulo: "Actualizar",
        detalle:
          "En el servidor: sudo bash /opt/nodara/scripts/actualizar.sh. Hace un respaldo, descarga la versión nueva, compila, aplica migraciones y reinicia. Si faltan las herramientas de respaldo (postgresql-client), las instala.",
      },
      {
        titulo: "HTTPS",
        detalle:
          "sudo bash /opt/nodara/deploy/https.sh activa HTTPS en el puerto 3443 (necesario para la cámara del celular y para instalar la app).",
      },
      {
        titulo: "Respaldos",
        detalle:
          "Se configuran y restauran desde Configuración → Salud y respaldos. Con Proxmox, además, conviene programar vzdump del contenedor.",
      },
      {
        titulo: "Clave de cifrado",
        detalle:
          "Si no está configurada, el sistema genera una al arrancar y la guarda en un archivo privado del almacenamiento. Guardá la copia desde Salud y respaldos.",
      },
    ],
  },
];

/** Tema de ayuda que corresponde a una pantalla (el de ruta más específica). */
export function temaDeRuta(pathname: string): string | null {
  let mejor: SeccionGuia | null = null;
  for (const s of GUIA) {
    if (!s.ruta || !pathname.startsWith(s.ruta)) continue;
    if (!mejor || s.ruta.length > (mejor.ruta?.length ?? 0)) mejor = s;
  }
  return mejor?.id ?? null;
}
