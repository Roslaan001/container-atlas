FROM node:22-alpine

WORKDIR /app
COPY --chown=node:node server.js ./server.js
LABEL org.container-atlas.lab="docker-health-check"
USER node
EXPOSE 8080
HEALTHCHECK --interval=3s --timeout=2s --start-period=2s --retries=2 CMD ["node", "-e", "fetch('http://127.0.0.1:8080/ready').then((r) => { if (!r.ok) console.error(r.status + ' ' + r.url); process.exit(r.ok ? 0 : 1); }).catch((err) => { console.error(err.message); process.exit(1); })"]
CMD ["node", "server.js"]
