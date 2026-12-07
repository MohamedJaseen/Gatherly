import { PrismaClient, Role, EventStatus } from "@prisma/client";
import { hash } from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await hash("GatherlyDev!2026", 12);
  const admin = await prisma.user.upsert({
    where: { email: "admin@gatherly.local" },
    update: {},
    create: { name: "Gatherly Admin", email: "admin@gatherly.local", passwordHash, role: Role.ADMIN },
  });
  const organizers = [
    await prisma.user.upsert({
    where: { email: "organizer@gatherly.local" },
    update: {},
    create: { name: "Gatherly Organizer", email: "organizer@gatherly.local", passwordHash, role: Role.ORGANIZER },
    }),
    await prisma.user.upsert({
      where: { email: "organizer2@gatherly.local" },
      update: {},
      create: { name: "City Makers Collective", email: "organizer2@gatherly.local", passwordHash, role: Role.ORGANIZER },
    }),
  ];
  const attendees = await Promise.all(["attendee", "attendee2", "attendee3"].map((handle, index) =>
    prisma.user.upsert({
      where: { email: `${handle}@gatherly.local` },
      update: {},
      create: { name: ["Demo Attendee", "Aarav Mehta", "Mira Shah"][index], email: `${handle}@gatherly.local`, passwordHash, role: Role.ATTENDEE },
    }),
  ));
  const categories = await Promise.all([
    ["community", "Community"],
    ["technology", "Technology"],
    ["arts-culture", "Arts & Culture"],
    ["wellness", "Wellness"],
    ["music", "Music"],
  ].map(([slug, name]) => prisma.eventCategory.upsert({
    where: { slug },
    update: {},
    create: { name, slug },
  })));
  const venues = await Promise.all([
    { name: "Gatherly Hall", address: "12 MG Road", city: "Bengaluru" },
    { name: "The Social Studio", address: "5 Koregaon Park", city: "Pune" },
  ].map((data) => prisma.venue.upsert({
    where: { name_city: { name: data.name, city: data.city } },
    update: {},
    create: data,
  })));
  for (let index = 1; index <= 15; index += 1) {
    const slug = `gatherly-community-meetup-${index}`;
    await prisma.event.upsert({
      where: { slug },
      update: {},
      create: {
        organizerId: organizers[(index - 1) % organizers.length].id,
        categoryId: categories[(index - 1) % categories.length].id,
        venueId: venues[(index - 1) % venues.length].id,
        title: `Gatherly Community Meetup ${index}`,
        slug,
        description: "Meet local creators and community builders for an evening of talks, ideas, and connection.",
        startsAt: new Date(Date.now() + index * 86400000),
        endsAt: new Date(Date.now() + index * 86400000 + 3 * 3600000),
        status: EventStatus.PUBLISHED,
        approvedAt: new Date(),
        ticketTypes: {
          create: [
            { name: "General Admission", price: 50000, capacity: 100 },
            { name: "Community", price: 25000, capacity: 50 },
          ],
          },
        community: { create: {} },
      },
    });
  }
  await prisma.notification.upsert({
    where: { id: "seed-welcome-notification" },
    update: {},
    create: {
      id: "seed-welcome-notification",
      userId: attendees[0].id,
      type: "WELCOME",
      title: "Welcome to Gatherly",
      body: "Explore local events and join the gatherings that feel like you.",
    },
  });
  void admin;
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
