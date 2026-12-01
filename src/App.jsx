import { useState, useEffect } from 'react';
import styles from './App.module.css';

const TEAM_VERTICALS = [
  'Processing & Imaging',
  'Infrastructure & Platform',
  'Data Transfer',
  'Core Review',
  'Search & Analytics',
  'Privacy Preservation and Collection',
];

const TAB_LABELS = {
  'Privacy Preservation and Collection': 'PPC',
};

const ROLES = ["AA", "AS", "Senior", "Lead"];
const ROLE_QUOTA = { AA: 5, AS: 5, Senior: 3, Lead: 3 };

function parseQCers(input) {
  return input
    .split(/[\n,]+/)
    .map((name) => name.trim())
    .filter(Boolean);
}

function parseQCTargets(input) {
  // For migration: parse lines like "Name (Role)" or just "Name"
  return input
    .split(/[\n,]+/)
    .map((line) => {
      const match = line.match(/^(.*?)\s*\((AA|AS|Senior|Lead)\)$/i);
      if (match) {
        return { name: match[1].trim(), role: match[2] };
      }
      return { name: line.trim(), role: "AA" };
    })
    .filter((obj) => obj.name);
}

function assignQCers(qcers, qcTargets) {
  // Run the assignment logic up to 20 times, pick the most balanced result
  let bestAssignments = null;
  let bestSkipped = null;
  let bestDiff = Infinity;
  let bestMax = Infinity;
  for (let run = 0; run < 20; run++) {
    // Shuffle QC Targets
    const shuffled = [...qcTargets].sort(() => Math.random() - 0.5);
    const assignments = {};
    qcers.forEach((qcer) => {
      assignments[qcer] = [];
    });
    // Track weighted value per QCer
    const qcerWeighted = Object.fromEntries(qcers.map((q) => [q, 0]));
    const skippedTargets = [];

    shuffled.forEach((qcTarget) => {
      // Exclude self-assignment
      const eligibleQCers = qcers.filter(
        (qcer) => qcer !== qcTarget.name
      );
      if (eligibleQCers.length === 0) {
        skippedTargets.push(qcTarget.name);
        return;
      }
      // Find the eligible QCer(s) with the lowest weighted total
      let minWeighted = Math.min(...eligibleQCers.map((qcer) => qcerWeighted[qcer]));
      const leastLoadedQCers = eligibleQCers.filter((qcer) => qcerWeighted[qcer] === minWeighted);
      // Randomly pick one if there's a tie
      const chosenQCer = leastLoadedQCers[Math.floor(Math.random() * leastLoadedQCers.length)];
      assignments[chosenQCer].push({ name: qcTarget.name, role: qcTarget.role });
      qcerWeighted[chosenQCer] += ROLE_QUOTA[qcTarget.role] || 0;
    });
    const weights = Object.values(qcerWeighted);
    const max = Math.max(...weights);
    const min = Math.min(...weights);
    const diff = max - min;
    if (
      diff < bestDiff ||
      (diff === bestDiff && max < bestMax)
    ) {
      bestAssignments = assignments;
      bestSkipped = skippedTargets;
      bestDiff = diff;
      bestMax = max;
    }
  }
  return { assignments: bestAssignments, skippedTargets: bestSkipped };
}

export default function App() {
  const [activeTab, setActiveTab] = useState(TEAM_VERTICALS[0]);
  const [qcersInput, setQCersInput] = useState('');
  const [qcTargetsInput, setQCTargetsInput] = useState('');
  const [assignments, setAssignments] = useState(null);
  const [lastAssigned, setLastAssigned] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [editingQCers, setEditingQCers] = useState(false);
  const [editingQCTargets, setEditingQCTargets] = useState(false);
  const [qcersDraft, setQCersDraft] = useState([]);   // array of { name }
  const [qcTargetsDraft, setQCTargetsDraft] = useState([]);
  const [showHowTo, setShowHowTo] = useState(false);
  const [showTabsMenu, setShowTabsMenu] = useState(false);
  const [isMobileTabs, setIsMobileTabs] = useState(window.innerWidth < 750);
  const [qcTargets, setQCTargets] = useState([]);
  const [animating, setAnimating] = useState(false);
  const [animationProgress, setAnimationProgress] = useState(0);

  // Load data for the active tab
  useEffect(() => {
    setLoading(true);
    fetch(`/api/tab-data?tab=${encodeURIComponent(activeTab)}`)
      .then(res => res.json())
      .then(data => {
        setQCersInput((data.qcers || []).join(', '));
        setQCTargetsInput(
          Array.isArray(data.qcTargets)
            ? data.qcTargets
                .map(q =>
                  typeof q === 'string'
                    ? q
                    : (q && q.name ? `${q.name} (${q.role || 'AA'})` : '')
                )
                .join(', ')
            : ''
        );
        setAssignments(data.assignments || null);
        setLastAssigned(data.lastAssigned || null);
        setError('');
        setLoading(false);
      })
      .catch(() => {
        setError('Failed to load data for this tab.');
        setLoading(false);
      });
  }, [activeTab]);

  useEffect(() => {
    const handleResize = () => {
      setIsMobileTabs(window.innerWidth < 750);
      if (window.innerWidth >= 750) setShowTabsMenu(false);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // On load, parse loaded qcTargetsInput (string) to array if needed
  useEffect(() => {
    if (typeof qcTargetsInput === "string") {
      setQCTargets(parseQCTargets(qcTargetsInput));
    } else if (Array.isArray(qcTargetsInput)) {
      setQCTargets(qcTargetsInput);
    }
  }, [qcTargetsInput]);

  // Save data to backend
  const saveTabData = (qcers, qcTargets, assignments) => {
    fetch('/api/tab-data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tab: activeTab,
        qcers,
        qcTargets,
        assignments,
      }),
    });
  };

  // Animated assignment reveal
  const animateAssignments = async (qcers, qcTargets, assignmentsObj) => {
    setAnimating(true);
    let tempAssignments = {};
    qcers.forEach(qcer => { tempAssignments[qcer] = []; });
    setAssignments({ ...tempAssignments });
    let flat = [];
    Object.entries(assignmentsObj).forEach(([qcer, targets]) => {
      targets.forEach(target => flat.push({ qcer, target }));
    });
    for (let i = 0; i < flat.length; i++) {
      const { qcer, target } = flat[i];
      tempAssignments[qcer] = [...tempAssignments[qcer], target];
      setAssignments({ ...tempAssignments });
      setAnimationProgress(((i + 1) / flat.length) * 100);
      await new Promise(res => setTimeout(res, 200));
    }
    setAnimating(false);
    setAnimationProgress(0);
  };

  const handleAssign = () => {
    const qcers = parseQCers(qcersInput);
    if (qcers.length === 0 || qcTargets.length === 0) {
      setError('Please enter at least one QCer and one QC Target.');
      setAssignments(null);
      return;
    }
    if (qcers.length > qcTargets.length) {
      setError('There should be more QC Targets than QCers.');
      setAssignments(null);
      return;
    }
    setError('');
    const { assignments: newAssignments, skippedTargets } = assignQCers(qcers, qcTargets);
    // Animate the assignment process
    animateAssignments(qcers, qcTargets, newAssignments);
    saveTabData(qcers, qcTargets, newAssignments);
    setLastAssigned(new Date());
    if (skippedTargets.length > 0) {
      setError(
        `Warning: The following QC Target(s) could not be assigned because they are also a QCer and there is no other QCer available: ${skippedTargets.join(', ')}`
      );
    }
  };

  // Save handler for QC Targets table
  const handleSaveQCTargets = () => {
    setQCTargets(qcTargetsDraft);
    setEditingQCTargets(false);
    saveTabData(parseQCers(qcersInput), qcTargetsDraft, assignments);
  };

  // QC Targets row handlers
  const handleQCTargetNameChange = (idx, value) => {
    setQCTargetsDraft((draft) =>
      draft.map((t, i) => (i === idx ? { ...t, name: value } : t))
    );
  };
  const handleQCTargetRoleChange = (idx, value) => {
    setQCTargetsDraft((draft) =>
      draft.map((t, i) => (i === idx ? { ...t, role: value } : t))
    );
  };
  const handleAddQCTarget = () => {
    setQCTargetsDraft((draft) => [...draft, { name: "", role: "AA" }]);
  };
  const handleRemoveQCTarget = (idx) => {
    setQCTargetsDraft((draft) => draft.filter((_, i) => i !== idx));
  };

  // QCers row handlers
  const handleQCerNameChange = (idx, value) => {
    setQCersDraft((draft) => draft.map((q, i) => i === idx ? { ...q, name: value } : q));
  };
  const handleAddQCer = () => {
    setQCersDraft((draft) => [...draft, { name: '' }]);
  };
  const handleRemoveQCer = (idx) => {
    setQCersDraft((draft) => draft.filter((_, i) => i !== idx));
  };

  return (
    <>
      <div className={styles.tabStrip}>
        <span className={styles.tabTitle}>QC Assignment Tool</span>
        {isMobileTabs ? (
          <div className={styles.hamburgerMenuWrapper}>
            <button
              className={styles.hamburgerButton}
              onClick={() => setShowTabsMenu((v) => !v)}
              aria-label="Open tab menu"
              type="button"
            >
              <span className={styles.hamburgerIcon}>
                <span></span>
                <span></span>
                <span></span>
              </span>
            </button>
          </div>
        ) : (
          <div className={styles.tabsGroup}>
            {TEAM_VERTICALS.map((vertical) => (
              <button
                key={vertical}
                className={
                  activeTab === vertical
                    ? `${styles.tab} ${styles.activeTab}`
                    : styles.tab
                }
                onClick={() => setActiveTab(vertical)}
                type="button"
              >
                {TAB_LABELS[vertical] || vertical}
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        className={styles.helpButton}
        onClick={() => setShowHowTo(true)}
        type="button"
        aria-label="How to use"
      >
        ?
      </button>
      {isMobileTabs && showTabsMenu && (
        <div className={styles.tabsDropdown}>
          {TEAM_VERTICALS.map((vertical) => (
            <button
              key={vertical}
              className={
                activeTab === vertical
                  ? `${styles.tab} ${styles.activeTab}`
                  : styles.tab
              }
              onClick={() => {
                setActiveTab(vertical);
                setShowTabsMenu(false);
              }}
              type="button"
            >
              {vertical}
            </button>
          ))}
        </div>
      )}
      <div className={styles.card}>
        {loading ? (
          <div className={styles.centered}>Loading...</div>
        ) : (
          <>
            <div className={styles.mainFlex}>
              {/* Left column: QCers and QC Targets lists */}
              <div className={styles.leftCol}>
                <div className={styles.qcersSection}>
                  <div className={`${styles.labelRow} ${styles.stickyRow}`}>
                    <label htmlFor="qcers">QCers</label>
                    {!editingQCers && (
                      <button
                        className={styles.iconButton}
                        onClick={() => {
                          setEditingQCers(true);
                          setQCersDraft(parseQCers(qcersInput).map(name => ({ name })));
                          setEditingQCTargets(false);
                        }}
                        type="button"
                        title="Edit QCers"
                        aria-label="Edit QCers"
                      >Edit</button>
                    )}
                  </div>
                  {editingQCers ? (
                    <>
                      <div className={styles.editRows}>
                        {qcersDraft.map((qcer, idx) => (
                          <div key={idx} className={styles.editRow}>
                            <input
                              type="text"
                              value={qcer.name}
                              onChange={e => handleQCerNameChange(idx, e.target.value)}
                              placeholder="e.g. Alice"
                            />
                            <button
                              type="button"
                              className={styles.deleteRowButton}
                              onClick={() => handleRemoveQCer(idx)}
                              title="Remove"
                            >×</button>
                          </div>
                        ))}
                      </div>
                      <div className={styles.buttonRow}>
                        <button type="button" onClick={handleAddQCer}>Add QCer</button>
                        <button onClick={() => {
                          const names = qcersDraft.map(q => q.name).filter(Boolean);
                          setQCersInput(names.join(', '));
                          setEditingQCers(false);
                          saveTabData(names, qcTargets, assignments);
                        }}>Save</button>
                        <button onClick={() => setEditingQCers(false)}>Cancel</button>
                      </div>
                    </>
                  ) : (
                    <div className={styles.listContainer}>
                      <table className={styles.qcTable}>
                        <thead>
                          <tr><th>Name</th></tr>
                        </thead>
                        <tbody>
                          {parseQCers(qcersInput).length === 0 ? (
                            <tr><td className={styles.muted}>No QCers listed</td></tr>
                          ) : (
                            parseQCers(qcersInput).map((name, idx) => (
                              <tr key={idx}>
                                <td title={name}>{name}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
                <div>
                  <div className={`${styles.labelRow} ${styles.stickyRow}`}>
                    <label>QC Targets</label>
                    {!editingQCTargets && (
                      <button
                        className={styles.iconButton}
                        onClick={() => {
                          setEditingQCTargets(true);
                          setQCTargetsDraft(qcTargets);
                          setEditingQCers(false);
                        }}
                        type="button"
                        title="Edit QC Targets"
                        aria-label="Edit QC Targets"
                      >Edit</button>
                    )}
                  </div>
                  {editingQCTargets ? (
                    <>
                      <div className={styles.editRows}>
                        {qcTargetsDraft.map((target, idx) => (
                          <div key={idx} className={styles.editRow}>
                            <input
                              type="text"
                              value={target.name}
                              onChange={e => handleQCTargetNameChange(idx, e.target.value)}
                              placeholder="e.g. Gilbert"
                            />
                            <select
                              value={target.role}
                              onChange={e => handleQCTargetRoleChange(idx, e.target.value)}
                            >
                              {ROLES.map(role => (
                                <option key={role} value={role}>{role}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className={styles.deleteRowButton}
                              onClick={() => handleRemoveQCTarget(idx)}
                              title="Remove"
                            >×</button>
                          </div>
                        ))}
                      </div>
                      <div className={styles.buttonRow}>
                        <button type="button" onClick={handleAddQCTarget}>Add Target</button>
                        <button onClick={handleSaveQCTargets}>Save</button>
                        <button onClick={() => { setEditingQCTargets(false); setQCTargetsDraft(qcTargets); }}>Cancel</button>
                      </div>
                    </>
                  ) : (
                    <div className={`${styles.listContainer} ${styles.scrollableList}`}>
                      <table className={styles.qcTable}>
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Role</th>
                          </tr>
                        </thead>
                        <tbody>
                          {qcTargets.length === 0 ? (
                            <tr><td colSpan={2} className={styles.muted}>No QC Targets listed</td></tr>
                          ) : (
                            qcTargets.map((target, idx) => (
                              <tr key={idx}>
                                <td title={target.name}>{target.name}</td>
                                <td>{target.role}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
              {/* Right column: assignments */}
              <div className={styles.rightCol}>
                <div className={styles.stickyHeader}>
                <div className={styles.labelRow}>
                  <label>Assignments</label>
                  <div className={styles.outputPanelHeaderActions}>
                    {animating && (
                      <span className={styles.secondaryText}>
                        {animationProgress.toFixed(0)}%
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleAssign}
                      disabled={animating}
                      title="Assign QCers"
                    >
                      {animating ? 'Assigning...' : 'Assign QCers'}
                    </button>
                  </div>
                </div>
                {error && (
                  <div className={styles.errorText}>{error}</div>
                )}
                {lastAssigned && (
                  <div className={styles.secondaryText}>
                    Last assigned: {new Date(lastAssigned).toLocaleString()}
                  </div>
                )}
                </div>
                <div className={`${styles.listContainer} ${styles.outputPanelPadded}`}>
                  {assignments ? (
                    <ul className={styles.noListStyle}>
                      {Object.entries(assignments).map(([qcer, assignedTargets]) => {
                        // Filter out empty assignments
                        const filteredTargets = assignedTargets.filter(({ name }) => name && name.trim() !== "");
                        // Tally by role
                        const roleCounts = {};
                        let weightedTotal = 0;
                        filteredTargets.forEach(({ role }) => {
                          roleCounts[role] = (roleCounts[role] || 0) + 1;
                          weightedTotal += ROLE_QUOTA[role] || 0;
                        });
                        // Build breakdown string to troubleshoot weights if needed
                        //const breakdown = Object.entries(roleCounts)
                        //  .map(([role, count]) => `${count} ${role} = ${count * (ROLE_QUOTA[role] || 0)}`)
                        //  .join(' + ');
                        return (
                          <li key={qcer} className={styles.assignmentItem}>
                            <strong title={qcer}>{qcer} ({weightedTotal} ticket{weightedTotal !== 1 ? 's' : ''}{/*{breakdown ? `: ${breakdown}` : ''}*/})</strong>
                            <ul className={styles.assignmentSubList}>
                              {filteredTargets.map(({ name, role }) => (
                                <li key={name + role} title={name}>
                                  {name} ({ROLE_QUOTA[role]})
                                </li>
                              ))}
                            </ul>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <span className={styles.muted}>Run an assignment to see results</span>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
      {/* Modal Overlay */}
      {showHowTo && (
        <div className={styles.modalOverlay}>
          <div className={styles.modalContent}>
            <h2>How to Use the QC Assignment Tool</h2>
            <ol>
              <li>
                <b>Select a Team Vertical:</b> Click a tab at the top to choose the relevant team or project area.
              </li>
              <li>
                <b>View or Edit QCers and QC Targets:</b> QCers are reviewers; QC Targets are those being reviewed.<br/>
                Click the <b>Edit</b> button in a section header to edit that list, then <b>Save</b>.<br/>
                <b>For QC Targets:</b> When editing, select a <b>role</b> (AA, AS, Senior, Lead) for each target. This determines the quota weight for assignment balancing.
              </li>
              <li>
                <b>Assign QCers:</b> Click <b>Assign QCers</b> to randomly assign reviewers, ensuring no one reviews themselves.<br/>
                <b>Balanced by Role:</b> The tool balances assignments so each QCer receives a fair distribution of targets, weighted by role quotas.
              </li>
              <li>
                <b>Review Assignments:</b> See the assignments and last assigned time on the right. Each QCer's assignment shows their total weighted ticket count.
              </li>
            </ol>
            <ul>
              <li><b>No Self-Review:</b> The tool never assigns someone to review themselves. Names must match exactly between both lists.</li>
              <li><b>Unassigned Targets:</b> If a QC Target can't be assigned, a warning appears.</li>
            </ul>
            <button
              className={`${styles.closeModalButton} ${styles.marginTop}`}
              onClick={() => setShowHowTo(false)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
