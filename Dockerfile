FROM node:20-alpine AS deps
WORKDIR /app

# pnpm via corepack (pin version to avoid fetching "latest"; use mirror registry when needed)
ARG PNPM_VERSION=9.15.6
ARG NPM_REGISTRY=https://registry.npmmirror.com
ENV COREPACK_NPM_REGISTRY=${NPM_REGISTRY}
ENV npm_config_registry=${NPM_REGISTRY}

RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
RUN pnpm config set node-linker hoisted

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile


FROM node:20-alpine AS builder
WORKDIR /app

ARG PNPM_VERSION=9.15.6
ARG NPM_REGISTRY=https://registry.npmmirror.com
ENV COREPACK_NPM_REGISTRY=${NPM_REGISTRY}
ENV npm_config_registry=${NPM_REGISTRY}

RUN corepack enable && corepack prepare pnpm@${PNPM_VERSION} --activate
RUN pnpm config set node-linker hoisted

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Ensure Next.js can load production env during build if needed
COPY .env.production ./.env.production

ENV NODE_ENV=production
RUN pnpm build


FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

# If your app relies on runtime reading of .env.production (server-only env), keep it in image.
COPY --from=builder /app/.env.production ./.env.production

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/node_modules ./node_modules

EXPOSE 3000

CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000"]
