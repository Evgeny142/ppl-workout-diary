export const PROGRAM = {
  Push: [
    { name: 'Жим штанги лёжа', target: '4 × 6–10', rest: '2,5–3 мин', restMax: 180 },
    { name: 'Жим гантелей на наклонной', target: '3 × 8–12', rest: '2 мин', restMax: 120 },
    { name: 'Жим гантелей сидя (плечи)', target: '3 × 8–12', rest: '90–120 сек', restMax: 120 },
    { name: 'Махи гантелями в стороны', target: '3 × 12–15', rest: '60–90 сек', restMax: 90 },
    { name: 'Разгибание рук на блоке', target: '3 × 10–15', rest: '60 сек', restMax: 60 }
  ],
  Pull: [
    { name: 'Подтягивания / Тяга верхнего блока', target: '4 × 8–12', rest: '2–2,5 мин', restMax: 150 },
    { name: 'Тяга штанги в наклоне', target: '3 × 8–12', rest: '2–2,5 мин', restMax: 150 },
    { name: 'Тяга горизонтального блока', target: '3 × 10–12', rest: '90–120 сек', restMax: 120 },
    { name: 'Тяга гантели в наклоне одной рукой', target: '3 × 10–12', rest: '90 сек', restMax: 90 },
    { name: 'Подъём штанги / гантелей на бицепс', target: '3 × 10–12', rest: '60–90 сек', restMax: 90 }
  ],
  Legs: [
    { name: 'Приседания со штангой', target: '4 × 6–10', rest: '2,5–3 мин', restMax: 180 },
    { name: 'Румынская тяга', target: '3 × 8–10', rest: '2–2,5 мин', restMax: 150 },
    { name: 'Жим ногами', target: '3 × 10–15', rest: '90–120 сек', restMax: 120 },
    { name: 'Сгибание ног лёжа', target: '3 × 10–15', rest: '60–90 сек', restMax: 90 },
    { name: 'Подъём на носки', target: '3 × 12–15', rest: '45–60 сек', restMax: 60 }
  ]
}

export const DAY_DESCRIPTIONS = {
  Push: "Грудь, плечи, трицепс",
  Pull: "Спина, задняя дельта, бицепс",
  Legs: "Ноги, ягодицы"
}

export function targetSets(exercise) {
  return Number.parseInt(exercise.target, 10)
}
