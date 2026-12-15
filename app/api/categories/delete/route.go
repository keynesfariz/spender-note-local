package route

import (
	"net/http"

	"cashnote/internal/domain"
	"cashnote/internal/httpx"
)

func POST(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}

	var body struct {
		CategoryIDs         []string `json:"categoryIds"`
		ReplaceWithCategory string   `json:"replaceWithCategory"`
	}
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	deleted, err := domain.DeleteCategories(gdb, body.CategoryIDs, body.ReplaceWithCategory)
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]int64{"deletedCount": deleted})
}
