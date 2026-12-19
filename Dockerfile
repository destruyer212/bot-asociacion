FROM node:24-bookworm-slim

RUN npm install --global pnpm@12.26.0
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN mkdir -p data
RUN pnpm build

ENV NODE_ENV=production
EXPOSE 3100
CMD ["sh", "-c", "pnpm db:migrate && pnpm start"]
