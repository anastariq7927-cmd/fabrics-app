import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';

// Data every team page needs: who is signed in, the people (to show avatars and pick who is in
// charge) and the task labels. Loaded once by the shell, reloaded when a page changes them.
const TeamContext = createContext(null);

export function TeamProvider({ token, me, children }) {
  const [people, setPeople] = useState([]);
  const [labels, setLabels] = useState([]);

  const reloadPeople = useCallback(() => api.team.people(token).then(setPeople).catch(() => {}), [token]);
  const reloadLabels = useCallback(() => api.team.labels(token).then(setLabels).catch(() => {}), [token]);

  useEffect(() => {
    reloadPeople();
    reloadLabels();
  }, [reloadPeople, reloadLabels]);

  const value = useMemo(() => {
    const personById = Object.fromEntries(people.map((p) => [p.id, p]));
    const labelById = Object.fromEntries(labels.map((l) => [l.id, l]));
    return {
      token,
      me,
      isManager: me.team.role === 'manager',
      myPersonId: me.team.personId,
      people,
      // Who can be picked for new work: active people, members first.
      assignable: people.filter((p) => p.active).sort((a, b) => Boolean(b.member) - Boolean(a.member) || a.name.localeCompare(b.name)),
      personById,
      labels,
      labelById,
      reloadPeople,
      reloadLabels,
    };
  }, [token, me, people, labels, reloadPeople, reloadLabels]);

  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeam() {
  return useContext(TeamContext);
}
