FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY instrumentation.cjs server.cjs ./
USER node
EXPOSE 8080
CMD ["node", "--require", "./instrumentation.cjs", "server.cjs"]
