FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json* tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY bot/package.json bot/

RUN npm install --workspace=packages/shared --workspace=bot

COPY packages/shared packages/shared
COPY bot bot

RUN npm run build --workspace=packages/shared && npm run build --workspace=bot

ENV NODE_ENV=production
CMD ["node", "bot/dist/index.js"]
