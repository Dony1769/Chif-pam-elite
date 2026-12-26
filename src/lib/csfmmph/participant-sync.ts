/** Participants actifs arrivés après le rendu de la page d'administration. */
export function participantsAddedSinceRender(
  currentIds: Iterable<string>,
  renderedIds: Iterable<string>,
): string[] {
  const rendered = new Set(renderedIds);
  return [...new Set(currentIds)].filter((id) => !rendered.has(id));
}
