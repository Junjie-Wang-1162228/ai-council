function isCjkCharacter(character) {
  return /[\u3400-\u9fff\uf900-\ufaff]/u.test(character);
}

export function estimateInputTokens(text) {
  const content = typeof text === 'string' ? text : '';

  if (!content) {
    return 0;
  }

  let cjkTokens = 0;
  let otherCharacters = 0;

  for (const character of content) {
    if (isCjkCharacter(character)) {
      cjkTokens += 1;
    } else if (!/\s/u.test(character)) {
      otherCharacters += 1;
    }
  }

  return cjkTokens + Math.ceil(otherCharacters / 4);
}
