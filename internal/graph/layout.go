package graph

// Lanes carry an index, not a colour, so the theme picks the colours: --lane-0 … --lane-6 in style.css.
const LaneColorCount = 7

type Label struct {
	Name   string `json:"name"`
	Type   string `json:"type"` // "head", "branch", "remote", "tag"
	Remote string `json:"remote,omitempty"`
}

type GraphEdge struct {
	FromCol    int `json:"fromCol"`
	ToCol      int `json:"toCol"`
	ColorIndex int `json:"colorIndex"`
}

type CommitNode struct {
	Hash         string
	Subject      string
	Author       string
	Date         string
	Timestamp    int64
	ParentHashes []string
}

type GraphRow struct {
	Hash         string      `json:"hash"`
	ShortHash    string      `json:"shortHash"`
	Subject      string      `json:"subject"`
	Author       string      `json:"author"`
	Date         string      `json:"date"`
	Timestamp    int64       `json:"timestamp"`
	ParentHashes []string    `json:"parentHashes"`
	Labels       []Label     `json:"labels"`
	Column       int         `json:"column"`
	ColorIndex   int         `json:"colorIndex"`
	EdgesIn      []GraphEdge `json:"edgesIn"`
	Edges        []GraphEdge `json:"edges"`
	MaxColumn    int         `json:"maxColumn"`
}

func BuildGraph(commits []CommitNode, labelMap map[string][]Label) []GraphRow {
	lanes := make([]string, 0, 8)
	laneColorMap := make(map[int]int)
	colorIdx := 0

	findLane := func(hash string) int {
		for i, h := range lanes {
			if h == hash {
				return i
			}
		}
		return -1
	}

	addLane := func(hash string) int {
		// Reuse empty slot first
		for i, h := range lanes {
			if h == "" {
				lanes[i] = hash
				laneColorMap[i] = colorIdx % LaneColorCount
				colorIdx++
				return i
			}
		}
		col := len(lanes)
		lanes = append(lanes, hash)
		laneColorMap[col] = colorIdx % LaneColorCount
		colorIdx++
		return col
	}

	rows := make([]GraphRow, 0, len(commits))

	for _, c := range commits {
		col := findLane(c.Hash)
		if col == -1 {
			col = addLane(c.Hash)
		}
		colorIndex := laneColorMap[col]

		var edges []GraphEdge

		// Pass-through for all other active lanes
		for j, h := range lanes {
			if j != col && h != "" {
				edges = append(edges, GraphEdge{FromCol: j, ToCol: j, ColorIndex: laneColorMap[j]})
			}
		}

		if len(c.ParentHashes) == 0 {
			lanes[col] = ""
		} else {
			p0 := c.ParentHashes[0]
			p0col := findLane(p0)
			if p0col == -1 || p0col == col {
				lanes[col] = p0
				p0col = col
			} else {
				// Parent already has a lane — converge to it
				lanes[col] = ""
			}
			edges = append(edges, GraphEdge{FromCol: col, ToCol: p0col, ColorIndex: colorIndex})

			for _, ph := range c.ParentHashes[1:] {
				phCol := findLane(ph)
				if phCol == -1 {
					phCol = addLane(ph)
				}
				edges = append(edges, GraphEdge{FromCol: col, ToCol: phCol, ColorIndex: colorIndex})
			}
		}

		maxCol := col
		for _, e := range edges {
			if e.FromCol > maxCol {
				maxCol = e.FromCol
			}
			if e.ToCol > maxCol {
				maxCol = e.ToCol
			}
		}

		labels := labelMap[c.Hash]
		if labels == nil {
			labels = []Label{}
		}

		rows = append(rows, GraphRow{
			Hash:         c.Hash,
			ShortHash:    c.Hash[:7],
			Subject:      c.Subject,
			Author:       c.Author,
			Date:         c.Date,
			Timestamp:    c.Timestamp,
			ParentHashes: c.ParentHashes,
			Labels:       labels,
			Column:       col,
			ColorIndex:   colorIndex,
			Edges:        edges,
			MaxColumn:    maxCol,
		})
	}

	// Second pass: populate EdgesIn from previous row's outgoing edges
	for i := 1; i < len(rows); i++ {
		rows[i].EdgesIn = rows[i-1].Edges
	}

	return rows
}
