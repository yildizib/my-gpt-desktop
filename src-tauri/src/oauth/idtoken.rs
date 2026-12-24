//! ID-token validation: signature against the published keys, issuer, audience, expiry and nonce.

use jsonwebtoken::jwk::JwkSet;
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use serde_json::Value;

use super::{ISSUER, OAuthError};

#[derive(Debug, PartialEq, Eq)]
pub struct IdentityClaims {
    pub subject: String,
    pub email: Option<String>,
}

fn invalid(reason: &str) -> OAuthError {
    OAuthError::Invalid(format!("the ID token {reason}"))
}

pub fn validate_id_token(
    token: &str,
    jwks: &Value,
    audience: &str,
    nonce: &str,
) -> Result<IdentityClaims, OAuthError> {
    let header = decode_header(token).map_err(|_| invalid("is malformed"))?;
    if header.alg != Algorithm::RS256 {
        return Err(invalid("uses an unexpected signature algorithm"));
    }
    let key_id = header.kid.ok_or_else(|| invalid("has no key id"))?;
    let key_set: JwkSet = serde_json::from_value(jwks.clone())
        .map_err(|_| invalid("could not be checked: bad key set"))?;
    let jwk = key_set
        .find(&key_id)
        .ok_or_else(|| invalid("was signed with an unknown key"))?;
    let key = DecodingKey::from_jwk(jwk).map_err(|_| invalid("could not be checked: bad key"))?;

    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_issuer(&[ISSUER]);
    validation.set_audience(&[audience]);
    validation.leeway = 60;
    let claims = decode::<Value>(token, &key, &validation)
        .map_err(|_| invalid("failed validation (signature, issuer, audience or expiry)"))?
        .claims;

    if claims["nonce"].as_str() != Some(nonce) {
        return Err(invalid("does not belong to this sign-in attempt"));
    }
    let subject = claims["sub"]
        .as_str()
        .ok_or_else(|| invalid("has no subject"))?
        .to_owned();
    Ok(IdentityClaims {
        subject,
        email: claims["email"].as_str().map(str::to_owned),
    })
}

#[cfg(test)]
pub(crate) mod test_support {
    use base64::Engine;
    use jsonwebtoken::{EncodingKey, Header};
    use serde_json::{Value, json};

    pub fn jwks() -> Value {
        serde_json::from_str(include_str!("../../tests/fixtures/oauth_test_jwks.json")).unwrap()
    }

    /// Signs claims with the test key (its public half is in the test key set).
    pub fn sign(claims: &Value) -> String {
        let encoded = include_str!("../../tests/fixtures/oauth_test_signing_key.der.b64");
        let der = base64::engine::general_purpose::STANDARD
            .decode(encoded.trim())
            .unwrap();
        let mut header = Header::new(jsonwebtoken::Algorithm::RS256);
        header.kid = Some("test-key".into());
        jsonwebtoken::encode(&header, claims, &EncodingKey::from_rsa_der(&der)).unwrap()
    }

    pub fn claims(audience: &str, nonce: &str, expires_in: i64) -> Value {
        let now = now();
        json!({
            "iss": "https://auth.openai.com", "aud": audience, "sub": "user-1",
            "email": "me@example.com", "nonce": nonce, "iat": now, "exp": now + expires_in,
        })
    }

    pub fn now() -> i64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_secs() as i64
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::test_support::{claims, jwks, sign};
    use super::*;

    #[test]
    fn a_valid_id_token_yields_the_verified_identity() {
        let token = sign(&claims("client-1", "n1", 600));

        let identity = validate_id_token(&token, &jwks(), "client-1", "n1").unwrap();

        assert_eq!(
            identity,
            IdentityClaims {
                subject: "user-1".into(),
                email: Some("me@example.com".into())
            }
        );
    }

    #[test]
    fn a_wrong_nonce_audience_expiry_issuer_or_signature_is_rejected() {
        let good = claims("client-1", "n1", 600);
        let mut other_issuer = good.clone();
        other_issuer["iss"] = json!("https://evil.example");
        let tampered = {
            let mut token = sign(&good);
            token.push('x');
            token
        };

        for (token, audience, nonce) in [
            (sign(&good), "client-1", "different-nonce"),
            (sign(&good), "other-client", "n1"),
            (sign(&claims("client-1", "n1", -3600)), "client-1", "n1"),
            (sign(&other_issuer), "client-1", "n1"),
            (tampered, "client-1", "n1"),
            ("not.a.jwt".to_owned(), "client-1", "n1"),
        ] {
            assert!(
                validate_id_token(&token, &jwks(), audience, nonce).is_err(),
                "accepted a bad token for audience {audience} nonce {nonce}"
            );
        }
    }

    #[test]
    fn a_token_signed_with_an_unknown_key_is_rejected() {
        let token = sign(&claims("client-1", "n1", 600));
        let other_keys = json!({ "keys": [] });

        assert!(validate_id_token(&token, &other_keys, "client-1", "n1").is_err());
    }
}
