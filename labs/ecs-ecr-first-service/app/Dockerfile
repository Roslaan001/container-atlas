FROM public.ecr.aws/docker/library/node:22-alpine
ARG APP_VERSION=1.0.0
ENV NODE_ENV=production
ENV APP_VERSION=${APP_VERSION}
WORKDIR /app
COPY --chown=node:node server.js ./server.js
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server.js"]
