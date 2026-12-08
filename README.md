# Amigo Secreto

Sorteo de amigo secreto por WhatsApp, sin correo, sin registro y sin servidor.

**https://nicoayalageo.github.io/amigo-secreto/**

1. Quien organiza anota nombres y números de WhatsApp y toca **Sortear**.
2. Se genera un link y un QR. Se puede mostrar el QR o mandar el link a cada persona con el botón de WhatsApp.
3. Cada participante abre el link, escribe su número y ve solo a quién le tocó.

Los resultados van cifrados dentro del propio link (AES-GCM, clave derivada del número de cada persona); nada se guarda en un servidor.

Pruebas: `node test.js`
