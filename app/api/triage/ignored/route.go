package route

import (
	"net/http"
	"strconv"

	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func GET(w http.ResponseWriter, r *http.Request) {
	gdb, ok := httpx.WithDB(w, r)
	if !ok {
		return
	}

	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	pageSize, _ := strconv.Atoi(q.Get("pageSize"))
	res, err := domain.ListIgnoredEmails(gdb, domain.ListIgnoredEmailsParams{
		SenderEmail: q.Get("senderEmail"),
		Search:      q.Get("search"),
		Page:        page,
		PageSize:    pageSize,
		SummaryOnly: q.Get("view") == "summary",
	})
	if err != nil {
		httpx.WriteDomainError(w, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, res)
}
