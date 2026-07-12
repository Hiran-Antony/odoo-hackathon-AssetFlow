export function calculateHealthScore(asset: { createdAt: string | Date; status: string }, repairCount: number, latestSeverity: number) {
  let score = 100;
  const age = Math.floor((Date.now() - new Date(asset.createdAt).getTime()) / (1000 * 60 * 60 * 24 * 30));
  
  let agePenalty = 0;
  if (age > 48) agePenalty = 30;
  else if (age > 24) agePenalty = 15;
  score -= agePenalty;

  let repairPenalty = 0;
  if (repairCount >= 3) repairPenalty = 25;
  else if (repairCount === 2) repairPenalty = 10;
  else if (repairCount === 1) repairPenalty = 5;
  score -= repairPenalty;

  let damagePenalty = 0;
  if (latestSeverity >= 7) damagePenalty = 20;
  else if (latestSeverity >= 4) damagePenalty = 10;
  score -= damagePenalty;

  if (asset.status === 'UNDER_MAINTENANCE') score -= 15;
  if (asset.status === 'RETIRED') return { score: 0, agePenalty: 0, repairPenalty: 0, damagePenalty: 0 };

  score = Math.max(0, Math.min(100, score));
  return { score, agePenalty, repairPenalty, damagePenalty };
}

export function getHealthLabel(score: number) {
  if (score >= 80) return "Healthy";
  if (score >= 50) return "Fair";
  return "At Risk";
}

export function getHealthColorClass(score: number) {
  if (score >= 80) return "bg-success/20 text-success border-success/30";
  if (score >= 50) return "bg-warning/20 text-warning border-warning/30";
  return "bg-danger/20 text-danger border-danger/30";
}
