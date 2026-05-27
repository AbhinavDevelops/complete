import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';
import Groq from 'groq-sdk';

type NutrientItem = {
    name: string;
    amount: number;
    unit: string;
    dailyValuePercent: number;
    dailyTarget: string;
    note?: string;
};

type AnalyzePayload = {
    recipeName?: string;
    macros?: {
        calories?: number | string;
        protein?: number | string;
        carbs?: number | string;
        fat?: number | string;
        fiber?: number | string;
        sugar?: number | string;
    };
    deficiencies?: string[];
    goal?: {
        label?: string;
        reasons?: string[];
    };
    nutrition?: {
        macronutrients?: NutrientItem[];
        limitThese?: NutrientItem[];
        getEnoughOfThese?: NutrientItem[];
        vitamins?: NutrientItem[];
        minerals?: NutrientItem[];
    };
};

const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY,
});
const COOKIE_NAME = 'friend_access';
const COOKIE_VALUE = 'granted';

function toNumber(value: unknown, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function mapNutritionList(list: unknown): NutrientItem[] {
    if (!Array.isArray(list)) return [];
    return list.reduce<NutrientItem[]>((acc, item) => {
        const row = item as Partial<NutrientItem>;
        if (!row?.name || !row?.unit) return acc;
        acc.push({
            name: String(row.name),
            amount: toNumber(row.amount),
            unit: String(row.unit),
            dailyValuePercent: toNumber(row.dailyValuePercent),
            dailyTarget: String(row.dailyTarget || ''),
            note: row.note ? String(row.note) : undefined,
        });
        return acc;
    }, []);
}

function defaultNutrition(macros: { protein: number; carbs: number; fat: number; fiber: number; sugar: number }) {
    const netCarbs = Math.max(0, macros.carbs - macros.fiber);
    return {
        macronutrients: [
            {
                name: 'Protein', amount: macros.protein, unit: 'g',
                dailyValuePercent: Math.round((macros.protein / 50) * 100), dailyTarget: 'of 50g daily value',
            },
            {
                name: 'Total Fat', amount: macros.fat, unit: 'g',
                dailyValuePercent: Math.round((macros.fat / 78) * 100), dailyTarget: 'of 78g daily value',
            },
            {
                name: 'Total Carbohydrates', amount: macros.carbs, unit: 'g',
                dailyValuePercent: Math.round((macros.carbs / 275) * 100), dailyTarget: 'of 275g daily value',
            },
            {
                name: 'Net Carbs', amount: netCarbs, unit: 'g',
                dailyValuePercent: 0, dailyTarget: '', note: `${macros.carbs}g total - ${macros.fiber}g fiber`,
            },
        ],
        limitThese: [
            {
                name: 'Total Sugars', amount: macros.sugar, unit: 'g',
                dailyValuePercent: Math.round((macros.sugar / 50) * 100), dailyTarget: 'of 50g recommended limit',
            },
        ],
        getEnoughOfThese: [
            {
                name: 'Dietary Fiber', amount: macros.fiber, unit: 'g',
                dailyValuePercent: Math.round((macros.fiber / 28) * 100), dailyTarget: 'of 28g daily value',
            },
        ],
        vitamins: [] as NutrientItem[],
        minerals: [] as NutrientItem[],
    };
}

function normalizeResult(payload: AnalyzePayload) {
    const safeMacros = {
        calories: toNumber(payload?.macros?.calories),
        protein: toNumber(payload?.macros?.protein),
        carbs: toNumber(payload?.macros?.carbs),
        fat: toNumber(payload?.macros?.fat),
        fiber: toNumber(payload?.macros?.fiber),
        sugar: toNumber(payload?.macros?.sugar),
    };

    const fallbackNutrition = defaultNutrition(safeMacros);
    const nutrition = {
        macronutrients: mapNutritionList(payload?.nutrition?.macronutrients),
        limitThese: mapNutritionList(payload?.nutrition?.limitThese),
        getEnoughOfThese: mapNutritionList(payload?.nutrition?.getEnoughOfThese),
        vitamins: mapNutritionList(payload?.nutrition?.vitamins),
        minerals: mapNutritionList(payload?.nutrition?.minerals),
    };

    return {
        recipeName: String(payload?.recipeName || 'Recipe Analysis'),
        macros: safeMacros,
        deficiencies: Array.isArray(payload?.deficiencies) ? payload.deficiencies.map(String) : [],
        goal: {
            label: (payload?.goal?.label === 'bulking' || payload?.goal?.label === 'maintaining' || payload?.goal?.label === 'cutting')
                ? payload.goal.label
                : 'maintaining',
            reasons: Array.isArray(payload?.goal?.reasons) ? payload.goal.reasons.map(String).slice(0, 3) : [],
        },
        nutrition: {
            macronutrients: nutrition.macronutrients.length ? nutrition.macronutrients : fallbackNutrition.macronutrients,
            limitThese: nutrition.limitThese.length ? nutrition.limitThese : fallbackNutrition.limitThese,
            getEnoughOfThese: nutrition.getEnoughOfThese.length ? nutrition.getEnoughOfThese : fallbackNutrition.getEnoughOfThese,
            vitamins: nutrition.vitamins,
            minerals: nutrition.minerals,
        },
    };
}

export async function POST(req: Request) {
    try {
        const cookieHeader = req.headers.get('cookie') || '';
        const authorized = cookieHeader.includes(`${COOKIE_NAME}=${COOKIE_VALUE}`);
        if (!authorized) {
            return NextResponse.json({ error: 'Access code required.' }, { status: 401 });
        }

        const { url } = await req.json();

        if (!url) {
            return NextResponse.json({ error: 'URL is required' }, { status: 400 });
        }

        // 1. Fetch and parse the recipe webpage
        const response = await fetch(url);
        const html = await response.text();
        const $ = cheerio.load(html);
        $('script, style, noscript, iframe, img, svg').remove();
        const recipeText = $('body').text().replace(/\s+/g, ' ').trim().slice(0, 8000);

        // 2. Prompt for a strict JSON response
        const systemPrompt = `You are a clinical dietitian. Analyze the provided recipe text. 
    You must respond ONLY with a raw JSON object containing the following structure:
    {
      "recipeName": "string",
      "macros": { "calories": number, "protein": number, "carbs": number, "fat": number, "fiber": number, "sugar": number },
      "deficiencies": ["string", "string"],
      "goal": {
        "label": "bulking" | "maintaining" | "cutting",
        "reasons": ["string", "string"]
            },
            "nutrition": {
                "macronutrients": [
                    { "name": "Protein", "amount": 67, "unit": "g", "dailyValuePercent": 135, "dailyTarget": "of 50g daily value" },
                    { "name": "Net Carbs", "amount": 101, "unit": "g", "dailyValuePercent": 0, "dailyTarget": "", "note": "128g total - 27g fiber" }
                ],
                "limitThese": [
                    { "name": "Saturated Fat", "amount": 10, "unit": "g", "dailyValuePercent": 52, "dailyTarget": "of 20g daily limit" },
                    { "name": "Sodium", "amount": 838, "unit": "mg", "dailyValuePercent": 36, "dailyTarget": "of 2300mg daily limit" }
                ],
                "getEnoughOfThese": [
                    { "name": "Dietary Fiber", "amount": 27, "unit": "g", "dailyValuePercent": 96, "dailyTarget": "of 28g daily value" },
                    { "name": "Vitamin C", "amount": 343, "unit": "mg", "dailyValuePercent": 382, "dailyTarget": "of 90mg daily value" }
                ],
                "vitamins": [
                    { "name": "Vitamin A", "amount": 428, "unit": "µg", "dailyValuePercent": 48, "dailyTarget": "of 900µg daily value" }
                ],
                "minerals": [
                    { "name": "Magnesium", "amount": 334, "unit": "mg", "dailyValuePercent": 80, "dailyTarget": "of 420mg daily value" }
                ]
      }
    }
    All macro values except calories must be numbers in grams (no units, just the number). Estimate realistically.
        For goal.label pick the single best fit based on calorie density, protein content, and fiber. For goal.reasons give 2-3 short practical reasons like "high protein supports muscle repair", "high fiber keeps you full longer", "low calorie density suits a deficit".
        For nutrition fields, include realistic estimates per serving with user-friendly names and accurate daily percentages.`;

        // 3. Call the Groq API
        const completion = await groq.chat.completions.create({
            model: 'openai/gpt-oss-120b',
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: `Recipe text: ${recipeText}` }
            ],
            temperature: 0.1,
        });

        const aiResponse = completion.choices[0]?.message?.content || '{}';

        // Clean up markdown block formatting if the model includes it
        const jsonString = aiResponse.replace(/```json/g, '').replace(/```/g, '').trim();
        const data = normalizeResult(JSON.parse(jsonString) as AnalyzePayload);

        return NextResponse.json(data);

    } catch (error) {
        console.error(error);
        return NextResponse.json({ error: 'Failed to analyze recipe. Make sure the URL is accessible.' }, { status: 500 });
    }
}
