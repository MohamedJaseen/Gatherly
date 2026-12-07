FROM node:20-alpine
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --no-frozen-lockfile
RUN pnpm db:generate
RUN pnpm --filter @gatherly/api build
EXPOSE 4000
CMD ["pnpm", "--filter", "@gatherly/api", "start"]
