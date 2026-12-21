import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { css } from "@emotion/react";
import Alert from "@brave/nala/react/alert";
import Button from "@brave/nala/react/button";
import Dialog from "@brave/nala/react/dialog";
import Icon from "@brave/nala/react/icon";
import Textarea from "@brave/nala/react/textarea";
import {
  createRecoveryToken,
  loadRecoveryToken,
  NoRefreshTokensError,
  PremiumRoomsConflictError,
  RECOVERY_TOKEN_LEARN_MORE_URL,
  savePendingRecoveryToken,
  TooManyRoomsError,
} from "../recovery";
import { premiumLoginUrl } from "../services";

interface RecoveryTokenDialogProps {
  isOpen: boolean;
  onClose: () => void;
  initialToken: string | null;
  hasConfabs: boolean;
}

const dialogStyles = css`
  --leo-dialog-backdrop-background: var(--leo-color-dialogs-scrim-background);

  /* Leo's button/icon stylesheets are injected into this dialog's shadow root
     the first time it opens, and their ":host { flex-grow: 1 }" rule then
     matches the <leo-dialog> host itself. The host is a flex child of the
     page's centered main column, so it would swallow all the free space and
     shove the cards behind it upwards. The dialog renders in the top layer,
     so the host never needs to occupy space in the page. */
  position: absolute;
`;

const bodyStyles = css`
  text-align: left;
  margin-bottom: calc(-1 * var(--padding));

  textarea {
    word-break: break-all;
  }

  textarea::placeholder {
    word-break: break-word;
    overflow-wrap: break-word;
  }
`;

const descriptionStyles = css`
  margin: var(--leo-spacing-xl) 0 0;

  a {
    color: var(--leo-color-text-interactive);
  }
`;

const actionsStyles = css`
  leo-button {
    flex-grow: 0;
  }
`;

const copyButtonStyles = css`
  all: unset;
  cursor: pointer;
  display: flex;
  align-items: center;
`;

const alertStyles = css`
  margin-top: var(--leo-spacing-xl);
`;

const conflictActionsStyles = css`
  display: flex;
  flex-direction: row;
  justify-content: flex-start;
  gap: var(--leo-spacing-m);
  margin-top: var(--leo-spacing-m);
  leo-button {
    flex-grow: 0;
    width: auto;
  }
`;

interface AlertState {
  type: "error" | "warning" | "success";
  message: string;
  showConflictActions?: boolean;
}

export default function RecoveryTokenDialog({
  isOpen,
  onClose,
  initialToken,
  hasConfabs,
}: RecoveryTokenDialogProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initialToken ?? "");
  const [alert, setAlert] = useState<AlertState | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRecovering, setIsRecovering] = useState(false);
  const [showCopyButton, setShowCopyButton] = useState(false);

  function setError(message: string) {
    setAlert({ type: "error", message });
  }

  async function handleGenerate() {
    setAlert(null);
    setIsGenerating(true);
    try {
      const token = await createRecoveryToken();
      setValue(token);
      setShowCopyButton(true);
    } catch (e) {
      if (e instanceof NoRefreshTokensError) {
        setError(t("recovery_token_error_no_tokens"));
      } else if (e instanceof TooManyRoomsError) {
        setError(t("recovery_token_error_too_many_rooms_backup"));
      } else {
        console.error(e);
        setError(t("recovery_token_error_generic"));
      }
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(value);
    setAlert({
      type: "success",
      message: t("recovery_token_dialog_copied_title"),
    });
  }

  async function performLoad(force: boolean) {
    if (!value.trim()) {
      setError(t("recovery_token_error_empty"));
      return;
    }
    setAlert(null);
    setIsRecovering(true);
    try {
      await loadRecoveryToken(value, force);
      onClose();
    } catch (e) {
      if (e instanceof PremiumRoomsConflictError) {
        setAlert({
          type: "warning",
          message: t("recovery_token_error_premium_conflict"),
          showConflictActions: true,
        });
      } else if (e instanceof TooManyRoomsError) {
        setError(t("recovery_token_error_too_many_rooms_restore"));
      } else {
        console.error(e);
        setError(t("recovery_token_error_generic"));
      }
    } finally {
      setIsRecovering(false);
    }
  }

  function handleSignIn() {
    savePendingRecoveryToken(value);
    window.location.href = premiumLoginUrl();
  }

  return (
    <Dialog isOpen={isOpen} showClose onClose={onClose} css={dialogStyles}>
      <span slot="title">{t("recovery_token_title")}</span>

      <div css={bodyStyles}>
        <Textarea
          mode="outline"
          placeholder={t(
            hasConfabs
              ? "recovery_token_dialog_textarea_placeholder"
              : "recovery_token_dialog_textarea_placeholder_no_tokens",
          )}
          value={value}
          onInput={({ value }) => {
            setValue(value);
            setShowCopyButton(false);
            setAlert(null);
          }}
        >
          <strong>{t("recovery_token_title")}</strong>
          {showCopyButton && (
            <button
              type="button"
              slot="right-icon"
              aria-label="Copy to clipboard"
              css={copyButtonStyles}
              onClick={handleCopy}
            >
              <Icon name="copy" />
            </button>
          )}
        </Textarea>

        {alert && (
          <Alert type={alert.type} css={alertStyles}>
            {alert.message}
            {alert.showConflictActions && (
              <div css={conflictActionsStyles}>
                <Button
                  kind="filled"
                  size="small"
                  onClick={handleSignIn}
                  isDisabled={isRecovering}
                >
                  {t("recovery_token_dialog_signin_button")}
                </Button>
                <Button
                  kind="plain"
                  size="small"
                  onClick={() => performLoad(true)}
                  isLoading={isRecovering}
                >
                  {t("recovery_token_dialog_load_free_button")}
                </Button>
              </div>
            )}
          </Alert>
        )}

        <p css={descriptionStyles}>
          <Trans
            i18nKey={
              hasConfabs
                ? "recovery_token_dialog_description"
                : "recovery_token_dialog_description_no_tokens"
            }
          />{" "}
          <a
            href={RECOVERY_TOKEN_LEARN_MORE_URL}
            target="_blank"
            rel="noreferrer"
          >
            {t("recovery_token_dialog_learn_more")}
          </a>
        </p>
      </div>

      <div slot="actions" css={actionsStyles}>
        <Button
          kind="plain"
          onClick={() => performLoad(false)}
          isLoading={isRecovering}
          isDisabled={isGenerating}
        >
          {t("recovery_token_dialog_load_button")}
        </Button>
        {hasConfabs && (
          <Button
            kind="filled"
            onClick={handleGenerate}
            isLoading={isGenerating}
            isDisabled={isRecovering}
          >
            {t("recovery_token_dialog_generate_button")}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
