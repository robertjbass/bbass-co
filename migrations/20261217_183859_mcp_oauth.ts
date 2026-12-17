import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "mcp_token" (
    "id" serial PRIMARY KEY NOT NULL,
    "owner_id" integer,
    "label" varchar NOT NULL,
    "expires_at" timestamp(3) with time zone NOT NULL,
    "refresh_expires_at" timestamp(3) with time zone,
    "revoked_at" timestamp(3) with time zone,
    "token_hash" varchar NOT NULL,
    "oauth_client_id" varchar NOT NULL,
    "oauth_redirect_uri" varchar NOT NULL,
    "oauth_code_hash" varchar,
    "oauth_code_challenge" varchar,
    "oauth_code_expires_at" timestamp(3) with time zone,
    "refresh_token_hash" varchar,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "mcp_token" ADD CONSTRAINT "mcp_token_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "mcp_token_owner_idx" ON "mcp_token" USING btree ("owner_id");
  CREATE UNIQUE INDEX "mcp_token_token_hash_idx" ON "mcp_token" USING btree ("token_hash");
  CREATE INDEX "mcp_token_updated_at_idx" ON "mcp_token" USING btree ("updated_at");
  CREATE INDEX "mcp_token_created_at_idx" ON "mcp_token" USING btree ("created_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "mcp_token" CASCADE;`)
}
