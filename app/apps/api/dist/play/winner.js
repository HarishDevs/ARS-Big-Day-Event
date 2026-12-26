import { randomInt } from 'node:crypto';
/** The chance of each gift relative to the others. Add a strategy here to change how winners are chosen. */
const CHANCE = {
    UNIFORM_ELIGIBLE: () => 1,
    WEIGHTED: gift => gift.weight,
};
/** Picks a gift. One without stock has no chance under any strategy. Null if nothing is left. */
export function pickWinner(gifts, strategy) {
    const eligible = gifts.filter(g => g.available > 0).map(gift => ({ gift, chance: CHANCE[strategy](gift) }));
    const total = eligible.reduce((sum, e) => sum + e.chance, 0);
    if (!total)
        return null;
    let ticket = randomInt(total);
    for (const { gift, chance } of eligible)
        if ((ticket -= chance) < 0)
            return gift;
    return null;
}
//# sourceMappingURL=winner.js.map