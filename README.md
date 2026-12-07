# Gatherly

Gatherly is a pnpm/Turborepo monorepo for event discovery, ticketing, and attendee communities. The current implementation is a working foundation, not a claim that every workflow in the product brief is complete; see [DEVELOPMENT_PROGRESS.md](./DEVELOPMENT_PROGRESS.md) for implemented scope and known gaps.

## Requirements

- Node.js 20+
- pnpm 9
- Docker Desktop (or local PostgreSQL 16 and Redis 7)

## Local setup

1. Copy `.env.example` to `.env` and set unique JWT secrets. Keep `.env` private.
2. Start dependencies: `docker compose up -d postgres redis`
3. Install packages: `pnpm install`
4. Generate the Prisma client: `pnpm db:generate`
5. Apply the local schema: `pnpm db:migrate`
6. Load development data: `pnpm db:seed`
7. Start the API and web app: `pnpm dev`

The web app is at http://localhost:3000 and the API at http://localhost:4000. Development seed accounts are `admin@gatherly.local`, `organizer@gatherly.local`, `organizer2@gatherly.local`, `attendee@gatherly.local`, `attendee2@gatherly.local`, and `attendee3@gatherly.local`, all with password `GatherlyDev!2026`. These are local-only accounts; never use them in production.

## Payments

Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` from a Razorpay test account to enable provider-backed checkout. Empty credentials must not be interpreted as successful payment. Webhook URLs and event selection are documented alongside the payment API as it is implemented.

## API overview

The versioned API is rooted at `/api/v1`; `/health` is the readiness endpoint, `/api/v1/docs` serves Swagger UI, and `/api/v1/openapi.json` returns the OpenAPI definition.

| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout` | Public/session | Create and rotate sessions |
| GET | `/events`, `/events/:id`, `/categories`, `/venues` | Public | Search published events and read event data |
| POST | `/organizer/applications` | Attendee | Apply for organizer access |
| GET | `/admin/organizer-applications`, `/admin/events/pending` | Admin | Review organizer/event submissions |
| POST | `/admin/organizer-applications/:id/decision`, `/admin/events/:id/decision` | Admin | Approve or reject submissions |
| POST | `/events` | Organizer | Submit event for moderation |
| GET/PATCH | `/organizer/events`, `/organizer/events/:id` | Organizer | List and edit owned events |
| GET | `/organizer/bookings` | Organizer | View attendees for owned events |
| POST | `/bookings` | Attendee | Reserve inventory and create Razorpay order |
| POST | `/payments/verify`, `/payments/webhook` | Session/provider | Verify provider payment and webhook |
| GET | `/bookings`, `/me`, `/notifications` | Session | Read account, bookings, and notifications |
| POST | `/tickets/verify` | Organizer/Admin | Verify and check in a ticket |
| GET/POST | `/communities/:id/posts`, `/communities/:id/join` | Member/attendee | Join and read/write event community |

Prices are integer paise in storage and in Razorpay requests; the web UI formats them as rupees. Search `maxPrice` is supplied in rupees.

## Environment

See `.env.example`. `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, and `JWT_REFRESH_SECRET` are required for normal operation. Razorpay test credentials are required to create checkout orders. Empty payment credentials intentionally disable checkout. Configure the Razorpay webhook endpoint at `/api/v1/payments/webhook` and subscribe to `payment.captured`. Do not put secret environment variables in `NEXT_PUBLIC_*`.

## Useful commands

- `pnpm dev` — run workspace development tasks
- `pnpm build` — build all packages
- `pnpm test` — run workspace tests
- `pnpm db:migrate` — create/apply a development migration
- `pnpm db:seed` — add local-only demo data

## AWS deployment outline

Build `apps/api/Dockerfile` and `apps/web/Dockerfile` from the repository root, push the images to ECR, and run them through ECS/Fargate or EKS behind an HTTPS load balancer. Use RDS PostgreSQL and ElastiCache Redis, store environment values in AWS Secrets Manager, point Razorpay webhooks to the public API endpoint, and run Prisma migrations as a one-off release task before shifting traffic. The Docker Compose credentials are for local development only.

## Local Compose

`docker compose up --build` starts PostgreSQL, Redis, API, and web; the API applies committed Prisma migrations before starting. Run `pnpm db:seed` from the host after the API/database are healthy to add the development accounts and event catalog. Compose secrets and database passwords are development defaults only; do not expose them publicly.
