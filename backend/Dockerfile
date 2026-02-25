# ── Stage 1: Build ──
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src

RUN npx tsc

# ── Stage 2: Production ──
FROM node:20-alpine

WORKDIR /app

# Install only production dependencies
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Copy Prisma client
COPY prisma ./prisma
RUN npx prisma generate

# Copy compiled JS
COPY --from=builder /app/dist ./dist

# Copy radar-worker (plain JS, no compilation needed)
COPY radar-worker ./radar-worker

# Health check
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost:3021/health || exit 1

EXPOSE 3021

CMD ["node", "dist/index.js"]
