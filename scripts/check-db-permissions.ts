import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is missing.");
}

const adapter = new PrismaPg({
  connectionString,
});

const prisma = new PrismaClient({
  adapter,
});

async function main() {
  try {
    const result = await prisma.$queryRaw<
      {
        active_role: string;
        session_role: string;
        database_name: string;
        can_select: boolean;
        can_insert: boolean;
        can_update: boolean;
        can_delete: boolean;
      }[]
    >`
      SELECT
        current_user AS active_role,
        session_user AS session_role,
        current_database() AS database_name,
        has_table_privilege(current_user, 'public.job_photo_upload_reservations', 'SELECT') AS can_select,
        has_table_privilege(current_user, 'public.job_photo_upload_reservations', 'INSERT') AS can_insert,
        has_table_privilege(current_user, 'public.job_photo_upload_reservations', 'UPDATE') AS can_update,
        has_table_privilege(current_user, 'public.job_photo_upload_reservations', 'DELETE') AS can_delete
    `;

    console.table(result);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(console.error);