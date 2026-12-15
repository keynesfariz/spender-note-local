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
		TagIDs []string `json:"tagIds"`
	}
	if err := httpx.DecodeJSON(w, r, &body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	deleted, err := domain.DeleteTags(gdb, body.TagIDs)
	if err != nil {
		httpx.WriteDomainErrorWithFallback(w, err, http.StatusBadRequest)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]int64{"deletedCount": deleted})
}
