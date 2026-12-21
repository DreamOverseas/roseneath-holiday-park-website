import React, { useState, useEffect } from 'react';
import { Modal, Tabs, Tab, Form, Button, InputGroup } from 'react-bootstrap';
import { exceedsPasswordLimit } from '../utils/memberPassword.mjs';
import Cookies from 'js-cookie';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from "react-i18next";
import DoTermsAndConditions from './DoTermsAndConditions';

// Environment variable assignments to be used in API calls.
const CMS_endpoint = import.meta.env.VITE_CMS_ENDPOINT;
const CMS_token = import.meta.env.VITE_CMS_TOKEN;
const email_service_endpoint = import.meta.env.VITE_EMAIL_API_ENDPOINT;

const LoginModal = ({ show, handleClose }) => {
  const navigate = useNavigate();
  const { i18n, t } = useTranslation();

  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  // State to manage the active tab. Default is 'login'
  const [activeTab, setActiveTab] = useState(() => {
    const urlTab = searchParams.get('tab');
    if (urlTab === 'login' || urlTab === 'register') {
      return urlTab;
    }
    return 'login';
  });

  /* Registration form state variables */
  const [regUserName, setRegUserName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regVerificationCode, setRegVerificationCode] = useState('');
  const [agreed, setAgreed] = useState(false);
  // This state holds the generated verification code after "Send Code" is clicked.
  const [generatedCode, setGeneratedCode] = useState(null);
  // Holds error or status messages for registration actions.
  const [regError, setRegError] = useState('');

  /* Login form state variables */
  const [showPassword, setShowPassword] = useState(false);
  const [loggingIn, setLoggingIn] = useState(false);
  // Holds error messages for login actions.
  const [loginError, setLoginError] = useState('');

  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (show) {
      const urlTab = searchParams.get('tab');
      if (urlTab === 'login' || urlTab === 'register') {
        setActiveTab(urlTab);
      }
    }
  }, [show, searchParams]);

  const handleCloseModal = () => {
    setShowPassword(false);
    setLoginError('');
    // Clear the tab parameter from URL when closing
    const newSearchParams = new URLSearchParams(searchParams);
    newSearchParams.delete('tab');
    setSearchParams(newSearchParams);
    handleClose();
  };

  /**
   * Helper function to validate email using a basic regex.
   */
  const validateEmail = (email) => {
    const re = /\S+@\S+\.\S+/;
    return re.test(email);
  };

  /**
 * Helper function to clear all form data in Modal
 */
  const clearModalData = () => {
    setRegEmail('');
    setShowPassword(false);
    setRegPassword('');
    setRegConfirmPassword('');
    setRegVerificationCode('');
    setRegError('');
  };

  /**
   * Handle clicking the "Send Code" button in the Registration tab.
   * Validates that required fields (User Name, Email, Password) are filled and that
   * the email address appears valid. If valid, generates a random 6-digit code,
   * stores it in state, and sends a POST request to the email service endpoint.
   */
  const handleSendCode = async () => {
    if (cooldown > 0) return;
    // Reset any existing error message.
    setRegError('');

    setCooldown(60);
    const timer = setInterval(() => {
      setCooldown(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    // Check that required fields are populated.
    if (!regUserName || !regEmail || !regPassword) {
      setRegError('Please fill out Name, Email, and Password fields before sending the code.');
      setCooldown(3);
      return;
    }
    if (exceedsPasswordLimit(regPassword)) {
      setRegError(t('member_pwd_limit'));
      setCooldown(0);
      return;
    }
    // Validate email format.
    if (!validateEmail(regEmail)) {
      setRegError('Invalid email address.');
      setCooldown(3);
      return;
    }
    // Generate a 6-digit code.
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    setGeneratedCode(code);

    try {
      // Send code to the email service endpoint with the required details.
      const res = await fetch(`${email_service_endpoint}/do-mail-code-verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          verify_code: code,
          from: 'Roseneath Holiday Park',
          email: regEmail
        })
      });
      if (!res.ok) {
        setRegError('Failed to send verification code. Please try again.');
        setCooldown(0);
      } else {
        setRegError('Verification code sent successfully.');
      }
    } catch (error) {
      setRegError('Error sending verification code. Please try again.');
      setCooldown(0);
    }
  };

  /**
   * Handle registration form submission.
   * Validates that all fields are filled, the passwords match,
   * and that the entered verification code matches the one generated.
   */
  const handleRegister = async () => {
    // Reset any error message.
    setRegError('');

    // Validate that all fields are non-empty.
    if (!regUserName || !regEmail || !regPassword || !regConfirmPassword || !regVerificationCode) {
      setRegError('Please fill out all registration fields.');
      return;
    }
    // Check that password is at least 8 characters.
    if (regPassword.length < 8 || exceedsPasswordLimit(regPassword)) {
      setRegError(t('login_pwd_info'));
      setCooldown(3);
      return;
    }
    // Validate that both password fields match.
    if (regPassword !== regConfirmPassword) {
      setRegError('Passwords do not match.');
      setCooldown(3);
      return;
    }
    // Must agree with our user aggreement
    if (!agreed) {
      setRegError('Please tick agree with our T&C.');
      return;
    }
    // Validate that the entered verification code matches the generated one.
    if (regVerificationCode !== generatedCode) {
      setRegError('Invalid verification code.');
      return;
    }

    try {
      // Create a new entry in the 'RHPMembership' collection type on Strapi.
      const req_body = JSON.stringify({
        data: {
          UserName: regUserName,
          Email: regEmail,
          Password: regPassword,
          IsMember: false
        }
      });
      const res = await fetch(`${CMS_endpoint}/api/rhp-memberships`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${CMS_token}`
        },
        body: req_body
      });
      if (res.ok) {
        const data = await res.json();
        // Set cookies for the authentication token and basic user details.
        Cookies.set('AuthToken', 'roseneath-holiday-park-website', { expires: 7 });
        const userCookie = {
          name: regUserName,
          email: regEmail,
          is_member: false,
          tenant_type: 'Guest'     // Default after registration
        };
        Cookies.set('user', JSON.stringify(userCookie));
        handleClose();
        clearModalData();
        navigate('/membership');
      } else {
        setRegError('Registration failed. Please try again. Your Email may have linked to an account.');
      }
    } catch (error) {
      console.error(error);
      setRegError('Error during registration. Please contact us and we are here for help!');
    }
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    if (loggingIn) return;
    // Password managers may fill the DOM without dispatching React change events.
    const form = new FormData(event.currentTarget);
    const loginEmail = form.get('email').trim();
    const loginPassword = form.get('password');
    setLoginError('');
    setShowPassword(false);
    if (!loginEmail || !loginPassword) {
      setLoginError('Please fill out both email and password.');
      return;
    }

    setLoggingIn(true);
    try {
      const res = await fetch(`${CMS_endpoint}/api/rhp-licence/session`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${CMS_token}`
        },
        body: JSON.stringify({
          email: loginEmail,
          password: loginPassword
        })
      });

      if (res.ok) {
        const {token, email = loginEmail} = await res.json();
        if (!token) throw Error('Missing session');
        Cookies.set('licenceSession', token, {sameSite:'strict', secure:window.location.protocol === 'https:'});
        const userRes = await fetch(
          `${CMS_endpoint}/api/rhp-memberships?filters[Email][$eq]=${encodeURIComponent(email)}`,
          {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${CMS_token}`
            }
          }
        );
        if (userRes.ok) {
          const userData = await userRes.json();
          const userAttributes = userData.data[0];
          // Create a base user cookie.
          let userCookie = {
            name: userAttributes.UserName,
            email: userAttributes.Email,
            is_member: userAttributes.IsMember,
            contact: userAttributes.Contact || 'Not Specified',
            tenant_type: userAttributes.TenantType
          };
          // If the user is a member, add additional fields to the cookie.
          if (userAttributes.IsMember) {
            userCookie = {
              ...userCookie,
              number: userAttributes.MembershipNumber || 'N/A',
              fname: userAttributes.FirstName || 'Not Specified',
              lname: userAttributes.LastName || 'Not Specified',
              exp: userAttributes.ExpiryDate || 'N/A',
              point: userAttributes.Point || 'N/A',
              discount_p: userAttributes.DiscountPoint || 'N/A'
            };
          }
          Cookies.set('user', JSON.stringify(userCookie));
          Cookies.set('AuthToken', 'roseneath-holiday-park-website', { expires: 7 });
          handleClose();
          clearModalData();
          navigate('/membership');
        } else {
          setLoginError('Failed to retrieve user data.');
        }
      } else {
        const messages = {
          400: 'Please check the email and password format.',
          401: 'Email or password not recognised. Check autofill or use Show to verify your password.',
          403: 'Login request blocked. Please contact us if this continues.',
          429: 'Too many login attempts. Please wait before trying again.'
        };
        setLoginError(messages[res.status] || 'Login service unavailable. Please try again later.');
      }
    } catch (error) {
      console.error(error);
      setLoginError('Could not complete login. Check your connection and try again.');
    } finally {
      setLoggingIn(false);
    }
  };

  return (
    <Modal dialogClassName="park-login" show={show} onHide={handleCloseModal} centered>
      {/* Modal Header with dynamic title based on active tab */}
      <Modal.Header closeButton>
        <Modal.Title><b>{activeTab === 'register' ? `${t("register_button")}` : `${t("login_button")}`}</b></Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {/* Tabs to switch between Register and Login. Default tab is Register */}
        <Tabs 
          activeKey={activeTab} 
          onSelect={(k) => {
            setActiveTab(k);
            setSearchParams({ tab: k });
          }} 
          style={{ display: 'flex', flexDirection: 'row' }} 
          fill 
          justify
        >
          <Tab eventKey="register" title={t("register_button")}>
            <Form className="mt-3">
              {/* User Name Field */}
              <Form.Group controlId="regUserName" className="mb-3">
                <Form.Label>{t("login_username")}</Form.Label>
                <Form.Control
                  type="text"
                  value={regUserName}
                  onChange={(e) => setRegUserName(e.target.value)}
                />
              </Form.Group>

              <Form.Group controlId="regEmail" className="mb-3">
                <Form.Label>{t("email")}</Form.Label>
                <Form.Control
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                />
              </Form.Group>

              <Form.Group controlId="regPassword" className="mb-3">
                <Form.Label>{t("login_pwd")}</Form.Label>
                <Form.Control
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                />
                <Form.Text muted>{t("login_pwd_info")}</Form.Text>
              </Form.Group>

              <Form.Group controlId="regConfirmPassword" className="mb-3">
                <Form.Label>{t("login_comf_pwd")}</Form.Label>
                <Form.Control
                  type="password"
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                />
              </Form.Group>

              <Form.Group controlId="regVerificationCode" className="mb-3">
                <Form.Label>{t("login_vrf_code")}</Form.Label>
                <InputGroup>
                  <Form.Control
                    type="text"
                    value={regVerificationCode}
                    onChange={(e) => setRegVerificationCode(e.target.value)}
                  />
                  <Button
                    variant="outline-secondary"
                    onClick={handleSendCode}
                    disabled={cooldown > 0}
                  >
                    {cooldown > 0 ? `${t("login_sent")}(${cooldown})` : `${t("login_send_code")}`}
                  </Button>
                </InputGroup>
              </Form.Group>

              {regError && <p className="text-danger">{regError}</p>}

              

              <Form.Group controlId="formAgreement" className="mb-3">
                <div className="d-flex align-items-center">
                  <Form.Check
                    required
                    type="checkbox"
                    id="formAgreementCheckbox"
                    className="me-2 mb-0"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    label="" 
                    isInvalid={!agreed}
                  />
                  <div className='text-sm text-right text-gray-600'>
                    {t("readTnC")} <DoTermsAndConditions defaultLang={i18n.language ? i18n.language : 'en'}/>
                  </div>
                </div>
              </Form.Group>

              <div className="text-end d-grid gap-2">
                <Button variant="primary" onClick={handleRegister} className="mt-2" >
                  {t("contactForm_submit")}
                </Button>
              </div>
            </Form>
          </Tab>

          <Tab eventKey="login" title={t("login_button")}>
            <Form className="mt-3" onSubmit={handleLogin}>
              <Form.Group controlId="loginEmail" className="mb-3">
                <Form.Label>{t("email")}</Form.Label>
                <Form.Control
                  type="email"
                  name="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required
                />
              </Form.Group>

              <Form.Group controlId="loginPassword" className="mb-3">
                <Form.Label>{t("login_pwd")}</Form.Label>
                <InputGroup>
                  <Form.Control
                    type={showPassword ? 'text' : 'password'}
                    name="password" autoComplete="current-password" required
                    autoCapitalize="none" spellCheck={false}
                  />
                  <Button type="button" variant="outline-secondary" aria-controls="loginPassword"
                    onClick={() => setShowPassword(value => !value)}>
                    {showPassword ? 'Hide' : 'Show'}
                  </Button>
                </InputGroup>
              </Form.Group>

              {loginError && <p role="alert" className="text-danger">{loginError}</p>}

              <div className="text-end d-grid gap-2">
                <Button variant="primary" type="submit" disabled={loggingIn}>
                  {loggingIn ? "Signing in…" : t("login_button")}
                </Button>
              </div>
            </Form>
          </Tab>
        </Tabs>
      </Modal.Body>
    </Modal >
  );
};

export default LoginModal;
