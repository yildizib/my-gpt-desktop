import { useEffect, useState } from "react";
import type { SshHost, ToolsApi } from "../../lib/tools-api";
import { SshGroups } from "./SshGroups";
import { SshHostForm } from "./SshHostForm";
import { SshHostList } from "./SshHostList";

/** The SSH hosts the model may use: a list, and a form to add, change, test and delete one. */
export function SshHostsSection({ api }: { api: ToolsApi }) {
  const [hosts, setHosts] = useState<SshHost[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [withSecret, setWithSecret] = useState<number[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [showGroups, setShowGroups] = useState(false);
  /** The number of the host in the form, "new" for one without a number, or null for the list. */
  const [openHost, setOpenHost] = useState<number | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listSshHosts().then(
      (list) => {
        setHosts(list);
        setLoaded(true);
      },
      (reason) => setError(String(reason)),
    );
    api.sshHostsWithSecret().then(setWithSecret, () => setWithSecret([]));
    api.sshGroups().then(setGroups, () => setGroups([]));
  }, [api]);

  async function saveList(next: SshHost[]): Promise<SshHost[]> {
    const savedList = await api.saveSshHosts(next);
    setHosts(savedList);
    setWithSecret(await api.sshHostsWithSecret());
    return savedList;
  }

  async function saveHost(next: SshHost, secret: string): Promise<SshHost> {
    const before = new Set(hosts.map((host) => host.id));
    const savedList = await saveList(
      next.id === 0
        ? [...hosts, next]
        : hosts.map((host) => (host.id === next.id ? { ...next, enabled: host.enabled } : host)),
    );
    const savedHost = savedList.find((host) =>
      next.id === 0 ? !before.has(host.id) : host.id === next.id,
    );
    if (!savedHost) throw "The host was not saved. Try again.";
    // from here on the form works on the saved host, so a second try cannot add it again
    setOpenHost(savedHost.id);
    if (secret) {
      try {
        await api.setSshSecret(savedHost.id, secret);
      } catch (reason) {
        throw `The host is saved, but its password or passphrase is not: ${String(reason)} Save again to retry.`;
      }
      setWithSecret(await api.sshHostsWithSecret());
    }
    return savedHost;
  }

  async function switchHost(host: SshHost) {
    setBusy(true);
    try {
      await saveList(
        hosts.map((item) => (item === host ? { ...host, enabled: !host.enabled } : item)),
      );
      setError(null);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function changeGroups(change: Promise<string[]>) {
    try {
      setGroups(await change);
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  }

  if (openHost !== null) {
    const saved = hosts.find((host) => host.id === openHost) ?? null;
    return (
      <SshHostForm
        saved={saved}
        api={api}
        groups={groups}
        secretSaved={saved !== null && withSecret.includes(saved.id)}
        otherNames={hosts.filter((host) => host !== saved).map((host) => host.name)}
        onSave={saveHost}
        onClearSecret={async () => {
          if (!saved) return;
          await api.clearSshSecret(saved.id);
          setWithSecret(await api.sshHostsWithSecret());
        }}
        onDelete={async () => {
          await saveList(hosts.filter((host) => host !== saved));
        }}
        onClose={() => setOpenHost(null)}
      />
    );
  }

  return (
    <>
      <div className="list-head">
        <p className="sub">
          The model can run a command only on a host that is switched on, and only after you allow
          that command. It never sees an address, a password or a key.
        </p>
        <button
          type="button"
          className="btn"
          aria-expanded={showGroups}
          onClick={() => setShowGroups(!showGroups)}
        >
          Manage groups
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!loaded || busy}
          onClick={() => setOpenHost("new")}
        >
          Add host
        </button>
      </div>
      {error && (
        <p className="form-result problem" role="alert">
          {error}
        </p>
      )}
      {showGroups && (
        <SshGroups
          groups={groups}
          hosts={hosts}
          onAdd={(name) => changeGroups(api.addSshGroup(name))}
          onDelete={(name) => changeGroups(api.deleteSshGroup(name))}
        />
      )}
      <SshHostList
        hosts={hosts}
        groups={groups}
        busy={busy}
        onOpen={(host) => setOpenHost(host.id)}
        onSwitch={(host) => void switchHost(host)}
      />
      {loaded && hosts.length === 0 && (
        <div className="card">
          <p>No hosts yet: the model cannot reach any machine.</p>
        </div>
      )}
    </>
  );
}
