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
	res, err := domain.ListTransactions(gdb.WithContext(r.Context()), domain.ListTransactionsParams{
		LedgerRange:            q.Get("ledgerRange"),
		Month:                  q.Get("month"),
		StartDate:              q.Get("startDate"),
		EndDate:                q.Get("endDate"),
		Category:               q.Get("category"),
		Tag:                    q.Get("tag"),
		AccountID:              q.Get("accountId"),
		Kind:                   q.Get("kind"),
		SourceType:             q.Get("sourceType"),
		DestinationAccountType: q.Get("destination_account_type"),
		Search:                 q.Get("search"),
		UnreviewedOnly:         q.Get("unreviewedOnly") == "true" || q.Get("unreviewedOnly") == "1",
		Page:                   page,
		PageSize:               pageSize,
	})
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusOK, res)
}

func POST(w http.ResponseWriter, r *http.Request) {
	gdb, err := db.GetDB()
	if err != nil {
		httpx.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}
	var input domain.CreateManualTransactionInput
	if err := httpx.DecodeJSON(w, r, &input); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if input.Kind != "" && !httpx.AllowLocalRequest(w, r, true) {
		return
	}
	tx, err := domain.CreateManualTransaction(gdb.WithContext(r.Context()), input)
	if err != nil {
		httpx.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, tx)
}
