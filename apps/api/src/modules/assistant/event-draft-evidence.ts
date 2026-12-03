// Only classify source phrases. Unknown or ambiguous facts remain editable empty fields.
export function sourcePhrase(value: string | null, text: string): string | null {
  const phrase = value?.trim();
  if (!phrase) return null;
  const index = text.toLocaleLowerCase('uk-UA').indexOf(phrase.toLocaleLowerCase('uk-UA'));
  if (index < 0 || /(?:^|\s)(?:не|not)\s*$/iu.test(text.slice(0, index))) return null;
  return phrase;
}

function positivePhrase(phrase: string | null): string {
  return /(?:^|\s)(?:не|not)\s/iu.test(phrase ?? '') ? '' : (phrase ?? '');
}

function exclusive<T extends string | boolean>(
  matches: ReadonlyArray<readonly [boolean, T]>
): T | null {
  const values = matches.filter(([matched]) => matched).map(([, value]) => value);
  return values.length === 1 ? values[0] : null;
}

export function participationFrom(phrase: string | null) {
  phrase = positivePhrase(phrase);
  return exclusive([
    [/за заяв|по заяв|схваленн|одобрен|approval|by request/iu.test(phrase ?? ''), 'REQUEST'],
    [
      /вільн\S* запис|свободн\S* запис|open registration|free registration/iu.test(phrase ?? ''),
      'FREE'
    ]
  ] as const);
}

export function formatFrom(phrase: string | null) {
  phrase = positivePhrase(phrase);
  return exclusive([
    [/онлайн|online|zoom|google meet|дистанційн|дистанцион/iu.test(phrase ?? ''), 'ONLINE'],
    [
      /офлайн|offline|наживо|(?:^|[\s,;])очно(?=$|[\s,;])|in person|in-person|вул\.|вулиц|улиц|street|кафе|кав.ярн/iu.test(
        phrase ?? ''
      ),
      'OFFLINE'
    ]
  ] as const);
}

export function ageFrom(phrase: string | null) {
  phrase = positivePhrase(phrase);
  return exclusive([
    [/(?:^|\D)18\s*\+|(?:від|от|from|aged?)\s*18(?!\d)/iu.test(phrase ?? ''), 'EIGHTEEN_PLUS'],
    [/(?:^|\D)16\s*\+|(?:від|от|from|aged?)\s*16(?!\d)/iu.test(phrase ?? ''), 'SIXTEEN_PLUS'],
    [
      /для всіх|для всех|всіх віков|всех возраст|без вікових обмежень|all ages/iu.test(
        phrase ?? ''
      ),
      'ALL'
    ]
  ] as const);
}

export function priceFrom(phrase: string | null): boolean | null {
  phrase = positivePhrase(phrase);
  phrase = phrase.replace(
    /(?:безкоштовн|безоплатн|бесплатн)\S*\s+(?:реєстрац|регистрац|запис)\S*/giu,
    ''
  );
  const amounts = [
    ...phrase.matchAll(
      /[$€£₴]\s*(\d+(?:[ \u00a0]\d{3})*(?:[.,]\d+)?)|(\d+(?:[ \u00a0]\d{3})*(?:[.,]\d+)?)\s*(?:грн|₴|uah|usd|eur|руб|₽|долар|доллар|євро|евро)/giu
    )
  ].map((match) => Number((match[1] ?? match[2])?.replace(/[ \u00a0]/gu, '').replace(',', '.')));
  return exclusive([
    [
      amounts.some((amount) => amount === 0) ||
        /безкоштовн|безоплатн|бесплатн|\bfree(?!\s+(?:registration|sign[ -]?up))\b/iu.test(
          phrase ?? ''
        ),
      true
    ],
    [
      amounts.some((amount) => amount > 0) ||
        /\bpaid\b|(?:^|[\s,;])платн\S* (?:вхід|вход|участь|участие)/iu.test(phrase ?? ''),
      false
    ]
  ] as const);
}

export function capacityFrom(phrase: string | null): number | null {
  const matches = [
    ...(phrase ?? '').matchAll(
      /(?<![\d.,+-])(\d+)\s*(?:місц|мест|учасник|участник|люд|осіб|чоловік|people|participants|seats|spots)/giu
    )
  ];
  const values = new Set(matches.map((match) => Number(match[1])));
  if (values.size !== 1) return null;
  const capacity = Number(matches[0]?.[1]);
  return capacity >= 1 && capacity <= 2_147_483_647 ? capacity : null;
}

export function groundedProse(value: string | null, text: string, min: number, max: number) {
  if (value === null) return null;
  const classifiers = [priceFrom, ageFrom, formatFrom, participationFrom, capacityFrom];
  const inventedFact = classifiers.some((classify) => {
    const suggested = classify(value);
    return suggested !== null && suggested !== classify(text);
  });
  const result = inventedFact ? text.slice(0, max).trim() : value;
  return result.length >= min ? result : null;
}

export function locationFrom(phrase: string | null, title?: string | null): string | null {
  // A copied date is still not a location. Let the organizer select the actual location.
  if (
    !phrase ||
    (phrase.toLocaleLowerCase('uk-UA') === title?.toLocaleLowerCase('uk-UA') &&
      !/вул\.|вулиц|улиц|street|кафе|кав.ярн/iu.test(phrase)) ||
    /\d{1,2}:\d{2}|^(?:(?:у|в|на)\s+)?(?:завтра|сьогодні|сегодня|tomorrow|понеділ\S*|вівтор\S*|серед[ауи]|четвер\S*|п.ятниц\S*|субот\S*|неділ\S*|понедель\S*|вторник\S*|среду|пятниц\S*|воскресен\S*)(?=\s|,|$)/iu.test(
      phrase
    )
  ) {
    return null;
  }
  return phrase;
}
