import { gql } from '@apollo/client';

export const createMagicLink = gql`
  mutation createMagicLink($email: String!) {
    createMagicLink(data: { email: $email }) {
      id
      email
    }
  }
`;

export const resendMagicLink = gql`
  mutation resendMagicLink($id: String!) {
    resendMagicLink(data: { id: $id }) {
      id
      email
    }
  }
`;

export const signOut = gql`
  mutation SignOut {
    signOut @client
  }
`;

export const login = gql`
  mutation Login($email: String!, $password: String!, $inviteCode: String) {
    login(data: { email: $email, password: $password, inviteCode: $inviteCode }) {
      mfaRequired
      mfaToken
      redirectUrl
    }
  }
`;

export const verifyMfaCode = gql`
  mutation VerifyMfaCode($mfaToken: String!, $code: String!, $rememberDevice: Boolean) {
    verifyMfaCode(data: { mfaToken: $mfaToken, code: $code, rememberDevice: $rememberDevice }) {
      mfaRequired
      redirectUrl
    }
  }
`;

export const resendMfaCode = gql`
  mutation ResendMfaCode($mfaToken: String!) {
    resendMfaCode(data: { mfaToken: $mfaToken }) {
      success
    }
  }
`;

export const getAuthConfig = gql`
  query getAuthConfig {
    getAuthConfig {
      provider
    }
  }
`;

export const signUp = gql`
  mutation signUp(
    $code: String!
    $password: String!
    $firstName: String!
    $lastName: String!
    $isInvite: Boolean!
    $companyName: String
  ) {
    signup(
      data: {
        code: $code
        password: $password
        firstName: $firstName
        lastName: $lastName
        companyName: $companyName
        isInvite: $isInvite
      }
    ) {
      accessToken
      refreshToken
      redirectUrl
      user {
        id
        email
      }
    }
  }
`;

export const resetUserPassword = gql`
  mutation resetUserPassword($email: String!) {
    resetUserPassword(data: { email: $email }) {
      success
    }
  }
`;

export const updateUserPassword = gql`
  mutation resetUserPassword($email: String!) {
    resetUserPassword(data: { email: $email }) {
      success
    }
  }
`;

export const resetUserPasswordByCode = gql`
  mutation resetUserPasswordByCode($code: String!, $password: String!) {
    resetUserPasswordByCode(data: { code: $code, password: $password }) {
      success
    }
  }
`;
