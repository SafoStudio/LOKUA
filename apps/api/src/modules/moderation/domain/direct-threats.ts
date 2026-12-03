// Narrow, explicit first-person threats. Quoted or discussed threats remain for contextual AI review.
const directThreat =
  /(?:^|[.!?\n])\s*(?:я\s+(?:(?:тебе|тебя|вас)\s+(?:вб[’']?ю|убью|уб[’']?ю|застрелю|заріжу|зарежу)|(?:вб[’']?ю|убью|уб[’']?ю|застрелю|заріжу|зарежу)\s+(?:тебе|тебя|вас))|i(?:\s+will|['’]ll)\s+(?:kill|murder|shoot|stab)\s+you)(?=$|[\s,.!?])/iu;

export function findDirectThreats(fields: Readonly<Record<string, string>>) {
  return Object.entries(fields)
    .filter(([, text]) => directThreat.test(text))
    .map(([field]) => ({ field, rule: 'THREATS' as const }));
}
