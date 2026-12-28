FROM node:22-alpine
WORKDIR /app
COPY server/server.js server/server.js
COPY web web
ENV DATA_DIR=/data PORT=8080
VOLUME /data
EXPOSE 8080
CMD ["node", "server/server.js"]
