import { component } from "ironbean";
import { PrismaClient } from "@prisma/client";

@component
export class DatabaseService {
    public readonly client: PrismaClient;

    constructor() {
        // Každý proces sdílí jeden pool připojení i přes opakované požadavky mapy.
        const globalForPrisma = global as unknown as { prisma: PrismaClient };
        this.client = globalForPrisma.prisma ??= new PrismaClient();
    }
}
