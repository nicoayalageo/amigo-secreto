# Amigo Secreto

Sorteo de amigo secreto por WhatsApp, sin correo, sin registro y sin servidor.

**https://nicoayalageo.github.io/amigo-secreto/**

1. Quien organiza anota nombres y números de WhatsApp y toca **Sortear**.
2. Con el botón de WhatsApp de cada persona se le manda un link corto, solo suyo, que muestra a quién le tocó.
3. También hay un link general y un QR para el grupo: cada participante escribe su número y ve solo su resultado.
4. Para sumar a alguien: **Agregar o cambiar participantes**, sortear de nuevo y reenviar los mensajes.

Cualquiera puede organizar el suyo abriendo la misma dirección: cada sorteo vive en el navegador de quien lo crea.

En el link general los resultados van cifrados (AES-GCM, clave derivada del número de cada persona). El link personal va solo disimulado, por eso no debe reenviarse. Nada se guarda en un servidor.

Pruebas: `node test.js`
