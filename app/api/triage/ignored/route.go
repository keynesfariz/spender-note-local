package route

import (
	"net/http"
	"strconv"

	"portspendernote/internal/db"
	"portspendernote/internal/domain"
	"portspendernote/internal/httpx"
)

func GET(w http.ResponseWriter, r *http.Request) {
	gdb, err := db.GetDB()
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	q := r.URL.Query()
	page, _ := strconv.Atoi(q.Get("page"))
	pageSize, _ := strconv.Atoi(q.Get("pageSize"))
	res, err := domain.ListIgnoredEmails(gdb.WithContext(r.Context()), domain.ListIgnoredEmailsParams{
		SenderEmail: q.Get("senderEmail"),
		Search:      q.Get("search"),
		Page:        page,
		PageSize:    pageSize,
		SummaryOnly: q.Get("view") == "summary",
	})
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	httpx.WriteJSON(w, http.StatusOK, res)
}
