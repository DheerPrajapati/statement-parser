import { defineRelations } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

// Enables db.query.<table> for every table. Add relations here later
// (second argument to defineRelations) to use `with` for joins.
export const relations = defineRelations(schema);

export const db = drizzle(process.env.DATABASE_URL!, { relations });
