package gitcli

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestPull_FastForwardModeMergesDivergedBranchWithoutConfig(t *testing.T) {
	dir, remote := initRepoWithRemote(t)
	if _, err := PushBranch(dir, "", false); err != nil {
		t.Fatal(err)
	}
	other := filepath.Join(t.TempDir(), "other")
	if _, err := Run(dir, "clone", "-q", remote, other); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{{"config", "user.email", "o@example.com"}, {"config", "user.name", "O"}} {
		if _, err := Run(other, args...); err != nil {
			t.Fatal(err)
		}
	}
	commitFile(t, other, "b.txt", "theirs\n", "their work")
	if _, err := Run(other, "push", "-q", "origin", "main"); err != nil {
		t.Fatal(err)
	}
	commitFile(t, dir, "c.txt", "mine\n", "my work")

	if err := Pull(dir, PullModeFastForward); err != nil {
		t.Fatalf("diverged pull should merge: %v", err)
	}
	log, err := Run(dir, "log", "--format=%s")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(log.Stdout, "their work") || !strings.Contains(log.Stdout, "my work") {
		t.Fatalf("pull lost a side: %q", log.Stdout)
	}
}
