package worker

import (
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode"
)

var h3DiagnosticSecrets = regexp.MustCompile(`(?i)\b(?:authorization|x-api-key|api[_-]?key|auth[_-]?secret|password|token|secret|card)["']?\s*[:=]\s*["']?(?:bearer\s+)?[^\s"'{};,]+|\bbearer\s+[^\s"'{};,]+|\b(?:RB-|sk-)[a-z0-9_-]+`)
var h3DiagnosticMedia = regexp.MustCompile(`(?i)//[^\s"'<>]+|data:[^\s"'<>]+|(?:h3\.)?coolhs\.com[^\s"'<>]*|/api/v1/(?:jobs|uploads)/[^\s"'<>]+|/(?:[^\s"'<>/]+/)*[^\s"'<>/]+\.(?:mp4|webm|mov|png|jpe?g|webp)(?:\?[^\s"'<>]*)?`)

func withH3Diagnostic(failure ContractFailure, stage, detail, apiKey string) ContractFailure {
	if strings.TrimSpace(detail) == "" {
		detail = failure.Message
	}
	message := "H3 " + stage + "：" + detail
	if apiKey != "" {
		message = strings.ReplaceAll(message, apiKey, redactedValue)
	}
	message = urlPattern.ReplaceAllString(message, "[URL]")
	message = h3DiagnosticMedia.ReplaceAllString(message, "[MEDIA]")
	message = h3DiagnosticSecrets.ReplaceAllString(message, redactedValue)
	message = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || unicode.Is(unicode.Cf, r) {
			return ' '
		}
		return r
	}, message)
	message = strings.Join(strings.Fields(message), " ")
	if runes := []rune(message); len(runes) > 1000 {
		message = string(runes[:1000]) + "..."
	}
	failure.Message, failure.Diagnostic = message, message
	failure.httpFailure = nil
	return failure
}

// Native H3 errors expose error/message, or FastAPI detail entries for HTTP 422.
// Never retain the whole body, validation input/ctx, or unrecognized fields.
func h3HTTPDiagnostic(err error) string {
	var failure ProviderHTTPError
	if !errors.As(err, &failure) {
		var policyFailure ContractFailure
		if !errors.As(err, &policyFailure) || policyFailure.httpFailure == nil {
			return ""
		}
		failure = *policyFailure.httpFailure
	}
	message := fmt.Sprintf("HTTP %d", failure.StatusCode)
	var response struct {
		Error   string `json:"error"`
		Message string `json:"message"`
		Detail  []struct {
			Loc  []any  `json:"loc"`
			Msg  string `json:"msg"`
			Type string `json:"type"`
		} `json:"detail"`
	}
	if json.Unmarshal([]byte(failure.Summary), &response) != nil {
		return message + "，上游未返回可解析的错误说明"
	}
	if response.Error != "" {
		message += " / " + response.Error
	}
	if response.Message != "" {
		message += "：" + response.Message
	}
	for index, detail := range response.Detail {
		if index >= 3 {
			break
		}
		var fields []string
		for _, field := range detail.Loc {
			switch value := field.(type) {
			case string:
				fields = append(fields, value)
			case float64:
				fields = append(fields, fmt.Sprint(value))
			}
		}
		message += "；" + strings.Join(fields, ".") + "：" + detail.Msg
		if detail.Type != "" {
			message += " (" + detail.Type + ")"
		}
	}
	return message
}
