FROM node:22-alpine

ENV NODE_ENV=production
ENV PORT=3000

WORKDIR /app
COPY dist/*.tgz /tmp/daymark-app.tgz
RUN tar -xzf /tmp/daymark-app.tgz --strip-components=1 -C /app && rm /tmp/daymark-app.tgz

VOLUME ["/app/data"]
EXPOSE 3000
CMD ["npm", "start"]
