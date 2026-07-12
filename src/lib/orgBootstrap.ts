import { prisma } from "./prisma";

/**
 * Seeds a brand-new organization with starter data so the first login isn't
 * a wall of empty screens: default asset categories (without which assets
 * can't even be registered), a starter department, and a few sample assets
 * in varied states so every dashboard/report has something to show.
 */
export async function bootstrapOrganization(organizationId: string) {
  const [electronics, furniture, equipment] = await Promise.all(
    ["Electronics", "Furniture", "Equipment"].map((name) =>
      prisma.assetCategory.create({ data: { organizationId, name } })
    )
  );
  await prisma.assetCategory.create({ data: { organizationId, name: "Vehicles" } });

  const general = await prisma.department.create({
    data: { organizationId, name: "General" },
  });

  const samples = [
    { tag: "AF-0001", name: "Demo Laptop", categoryId: electronics.id, status: "AVAILABLE", location: "Storage", cost: 85000 },
    { tag: "AF-0002", name: "Demo Monitor", categoryId: electronics.id, status: "AVAILABLE", location: "Storage", cost: 25000 },
    { tag: "AF-0003", name: "Demo Office Chair", categoryId: furniture.id, status: "AVAILABLE", location: "Floor 1", cost: 15000 },
    { tag: "AF-0004", name: "Demo Meeting Room", categoryId: equipment.id, status: "AVAILABLE", isBookable: true, location: "Floor 1" },
  ];
  for (const s of samples) {
    await prisma.asset.create({
      data: {
        organizationId,
        tag: s.tag,
        name: s.name,
        categoryId: s.categoryId,
        status: s.status,
        isBookable: s.isBookable ?? false,
        location: s.location,
        departmentId: general.id,
        acquisitionCost: s.cost,
        acquisitionDate: new Date(),
      },
    });
  }
}
